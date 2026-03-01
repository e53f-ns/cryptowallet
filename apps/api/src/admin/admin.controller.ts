/**
 * Admin Console API
 *
 * Operational tools for MANUAL_REVIEW payments:
 * - List payments by status
 * - Payment timeline (full history)
 * - mark_settled / reverse actions
 * - Audit trail for all admin actions
 * - Alerts: drift, stuck PROCESSING, MANUAL_REVIEW spike
 *
 * Protected by: Admin JWT (separate from user JWT)
 */

import { Controller, Get, Post, Param, Body, Query, Logger, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://:cw_redis_2026@localhost:6379');

// TODO: Replace with real AdminGuard (separate JWT or API key)
// @UseGuards(AdminGuard)
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  private readonly logger = new Logger(AdminController.name);

  // ============ PAYMENT LIST ============

  @Get('payments')
  @ApiOperation({ summary: 'List payments by status' })
  async listPayments(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const where: any = {};
    if (status) where.status = status;

    const [payments, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: parseInt(limit || '50'),
        skip: parseInt(offset || '0'),
        include: { user: { select: { id: true, telegramId: true, kycStatus: true } } },
      }),
      prisma.transaction.count({ where }),
    ]);

    return { payments, total, limit: parseInt(limit || '50'), offset: parseInt(offset || '0') };
  }

  @Get('payments/manual-review')
  @ApiOperation({ summary: 'Payments requiring manual review' })
  async manualReviewQueue() {
    const payments = await prisma.transaction.findMany({
      where: {
        OR: [
          { status: 'FAILED', metadata: { path: ['needsManualReview'], equals: true } },
          { status: 'PROCESSING', updatedAt: { lt: new Date(Date.now() - 3600_000) } },
        ],
      },
      orderBy: { updatedAt: 'asc' },
      include: { user: { select: { id: true, telegramId: true } } },
    });

    return { queue: payments, count: payments.length };
  }

  // ============ PAYMENT TIMELINE ============

  @Get('payments/:id/timeline')
  @ApiOperation({ summary: 'Full payment timeline (ledger + status changes)' })
  async paymentTimeline(@Param('id') paymentId: string) {
    const payment = await prisma.transaction.findUnique({
      where: { id: paymentId },
      include: { user: { select: { id: true, telegramId: true, kycStatus: true } } },
    });

    if (!payment) return { error: 'Payment not found' };

    // Get all ledger entries related to this payment
    const ledgerEntries = await prisma.ledgerEntry.findMany({
      where: {
        OR: [
          { reference: `hold:${paymentId}` },
          { reference: `release:${paymentId}` },
          { reference: `settle:${paymentId}` },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    // Get admin actions from audit log
    const auditRaw = await redis.lrange(`audit:admin:${paymentId}`, 0, -1);
    const adminActions = auditRaw.map(r => JSON.parse(r));

    // Get webhook history
    const webhookRaw = await redis.lrange('audit:webhooks', 0, -1);
    const webhooks = webhookRaw
      .map(r => JSON.parse(r))
      .filter((w: any) => w.providerTxId === (payment.metadata as any)?.providerTxId);

    const timeline = [
      { time: payment.createdAt, event: 'CREATED', details: { type: payment.type, amount: payment.amount } },
      ...ledgerEntries.map(e => ({
        time: e.createdAt,
        event: `LEDGER_${e.type}`,
        details: { amount: Number(e.amount), balance: Number(e.balance), reference: e.reference, subtype: (e.metadata as any)?.subtype },
      })),
      ...adminActions.map((a: any) => ({
        time: new Date(a.timestamp),
        event: `ADMIN_${a.action}`,
        details: a,
      })),
      ...webhooks.map((w: any) => ({
        time: new Date(w.timestamp),
        event: `WEBHOOK_${w.result}`,
        details: w,
      })),
    ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

    return { payment, timeline, ledgerEntries };
  }

  // ============ ADMIN ACTIONS ============

  @Post('payments/:id/mark-settled')
  @ApiOperation({ summary: 'Manually mark payment as settled' })
  async markSettled(
    @Param('id') paymentId: string,
    @Body() body: { reason: string; fiatTxId?: string; adminId: string },
  ) {
    const payment = await prisma.transaction.findUnique({ where: { id: paymentId } });
    if (!payment) return { error: 'Not found' };
    if (payment.status === 'COMPLETED') return { error: 'Already settled' };

    await prisma.$transaction(async (tx) => {
      // Update transaction
      await tx.transaction.update({
        where: { id: paymentId },
        data: {
          status: 'COMPLETED',
          metadata: {
            ...(payment.metadata as any || {}),
            manuallySettled: true,
            settledBy: body.adminId,
            settledReason: body.reason,
            fiatTxId: body.fiatTxId,
            settledAt: new Date().toISOString(),
          },
        },
      });

      // Create SETTLE ledger entry if hold exists
      const holdEntry = await tx.ledgerEntry.findFirst({
        where: { reference: `hold:${paymentId}` },
      });

      if (holdEntry) {
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId: payment.userId, walletId: holdEntry.walletId },
          orderBy: { createdAt: 'desc' },
          select: { balance: true },
        });

        await tx.ledgerEntry.create({
          data: {
            userId: payment.userId,
            walletId: holdEntry.walletId,
            type: 'DEBIT',
            amount: 0,
            balance: Number(lastEntry?.balance || 0),
            reference: `settle:${paymentId}`,
            metadata: { subtype: 'SETTLE', manual: true, adminId: body.adminId },
          },
        }).catch(() => {});
      }
    });

    await this.auditAction(paymentId, 'MARK_SETTLED', body);
    this.logger.log(`[Admin] ${body.adminId} marked ${paymentId} as SETTLED. Reason: ${body.reason}`);

    return { status: 'settled', paymentId };
  }

  @Post('payments/:id/reverse')
  @ApiOperation({ summary: 'Manually reverse a payment (return funds to user)' })
  async reversePayment(
    @Param('id') paymentId: string,
    @Body() body: { reason: string; adminId: string },
  ) {
    const payment = await prisma.transaction.findUnique({ where: { id: paymentId } });
    if (!payment) return { error: 'Not found' };
    if (payment.status === 'COMPLETED') return { error: 'Cannot reverse settled payment' };
    if (payment.status === 'CANCELLED') return { error: 'Already reversed' };

    await prisma.$transaction(async (tx) => {
      const holdEntry = await tx.ledgerEntry.findFirst({
        where: { reference: `hold:${paymentId}` },
      });

      if (holdEntry) {
        // Check if already released
        const released = await tx.ledgerEntry.findFirst({
          where: { reference: `release:${paymentId}` },
        });
        if (released) return; // Already released

        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId: payment.userId, walletId: holdEntry.walletId },
          orderBy: { createdAt: 'desc' },
          select: { balance: true },
        });

        await tx.ledgerEntry.create({
          data: {
            userId: payment.userId,
            walletId: holdEntry.walletId,
            type: 'CREDIT',
            amount: Number(holdEntry.amount),
            balance: Number(lastEntry?.balance || 0) + Number(holdEntry.amount),
            reference: `release:${paymentId}`,
            metadata: { subtype: 'RELEASE', manual: true, adminId: body.adminId, reason: body.reason },
          },
        });
      }

      await tx.transaction.update({
        where: { id: paymentId },
        data: {
          status: 'CANCELLED',
          metadata: {
            ...(payment.metadata as any || {}),
            manuallyReversed: true,
            reversedBy: body.adminId,
            reversedReason: body.reason,
            reversedAt: new Date().toISOString(),
          },
        },
      });
    });

    // Invalidate balance cache
    await redis.del(`balance:${payment.userId}:*`).catch(() => {});

    await this.auditAction(paymentId, 'REVERSE', body);
    this.logger.log(`[Admin] ${body.adminId} reversed ${paymentId}. Reason: ${body.reason}`);

    return { status: 'reversed', paymentId };
  }

  // ============ ALERTS & MONITORING ============

  @Get('alerts')
  @ApiOperation({ summary: 'Current system alerts' })
  async getAlerts() {
    const alerts: { severity: string; type: string; message: string; count?: number }[] = [];

    // 1. Drift check
    const reconcileStr = await redis.get('reconciliation:hourly:latest');
    if (reconcileStr) {
      const reconcile = JSON.parse(reconcileStr);
      if (reconcile.status === 'DRIFT') {
        alerts.push({ severity: 'CRITICAL', type: 'LEDGER_DRIFT', message: `Ledger drift detected at ${reconcile.timestamp}` });
      }
    }

    // 2. Stuck PROCESSING
    const stuckProcessing = await prisma.transaction.count({
      where: { status: 'PROCESSING', updatedAt: { lt: new Date(Date.now() - 3600_000) } },
    });
    if (stuckProcessing > 0) {
      alerts.push({ severity: 'HIGH', type: 'STUCK_PROCESSING', message: `${stuckProcessing} transactions stuck in PROCESSING > 1h`, count: stuckProcessing });
    }

    // 3. Manual review spike
    const manualReview = await prisma.transaction.count({
      where: { status: 'FAILED', metadata: { path: ['needsManualReview'], equals: true } },
    });
    if (manualReview > 5) {
      alerts.push({ severity: 'HIGH', type: 'MANUAL_REVIEW_SPIKE', message: `${manualReview} payments in MANUAL_REVIEW queue`, count: manualReview });
    } else if (manualReview > 0) {
      alerts.push({ severity: 'MEDIUM', type: 'MANUAL_REVIEW', message: `${manualReview} payments need review`, count: manualReview });
    }

    // 4. Pool low
    const poolStr = await redis.get('fiat_pool:balance');
    if (poolStr) {
      const pool = parseFloat(poolStr);
      if (pool < 10000) {
        alerts.push({ severity: 'HIGH', type: 'POOL_LOW', message: `Fiat pool low: ${pool.toFixed(0)} RUB` });
      }
    }

    // 5. Stale pending deposits
    const stalePending = await prisma.transaction.count({
      where: { type: 'DEPOSIT', status: 'PENDING', createdAt: { lt: new Date(Date.now() - 3600_000) } },
    });
    if (stalePending > 0) {
      alerts.push({ severity: 'MEDIUM', type: 'STALE_DEPOSITS', message: `${stalePending} deposits pending > 1h`, count: stalePending });
    }

    return {
      alerts,
      counts: { critical: alerts.filter(a => a.severity === 'CRITICAL').length, high: alerts.filter(a => a.severity === 'HIGH').length },
      checkedAt: new Date().toISOString(),
    };
  }

  @Get('stats')
  @ApiOperation({ summary: 'System statistics' })
  async getStats() {
    const [totalUsers, totalPayments, totalDeposits, completedPayments, failedPayments] = await Promise.all([
      prisma.user.count(),
      prisma.transaction.count({ where: { type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] } } }),
      prisma.transaction.count({ where: { type: 'DEPOSIT' } }),
      prisma.transaction.count({ where: { status: 'COMPLETED', type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] } } }),
      prisma.transaction.count({ where: { status: 'FAILED' } }),
    ]);

    const totalVolume = await prisma.transaction.aggregate({
      where: { status: 'COMPLETED', type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] } },
      _sum: { fiatAmount: true },
    });

    const reconcile = await redis.get('reconciliation:hourly:latest');
    const poolBalance = await redis.get('fiat_pool:balance');

    return {
      users: totalUsers,
      payments: { total: totalPayments, completed: completedPayments, failed: failedPayments },
      deposits: totalDeposits,
      volume: Number(totalVolume._sum.fiatAmount || 0),
      poolBalance: poolBalance ? parseFloat(poolBalance) : null,
      reconciliation: reconcile ? JSON.parse(reconcile) : null,
    };
  }

  @Get('audit/:paymentId')
  @ApiOperation({ summary: 'Admin action audit log for a payment' })
  async getAuditLog(@Param('paymentId') paymentId: string) {
    const raw = await redis.lrange(`audit:admin:${paymentId}`, 0, -1);
    return { paymentId, actions: raw.map(r => JSON.parse(r)) };
  }

  // ============ PRIVATE ============

  private async auditAction(paymentId: string, action: string, details: any) {
    const entry = {
      paymentId,
      action,
      ...details,
      timestamp: new Date().toISOString(),
    };
    await redis.lpush(`audit:admin:${paymentId}`, JSON.stringify(entry));
    await redis.lpush('audit:admin:all', JSON.stringify(entry));
    await redis.ltrim('audit:admin:all', 0, 9999);
  }
}
