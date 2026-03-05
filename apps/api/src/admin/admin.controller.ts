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

import { Controller, Get, Post, Param, Body, Query, Logger, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminRoleGuard)
@Controller('admin')
export class AdminController {
  private readonly logger = new Logger(AdminController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  // ============ RECONCILIATION REPORT ============

  @Get('reconciliation/report')
  @ApiOperation({ summary: 'Reconciliation report: on-chain ↔ ledger ↔ payouts' })
  async reconciliationReport() {
    const driftThreshold = Number(process.env.RECONCILE_DRIFT_THRESHOLD || '0.01');

    const [allDeposits, allPayments, ledgerCredits, paymentLedgerRefs, poolEntries] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { type: 'DEPOSIT' },
        select: { id: true, txHash: true, metadata: true },
      }),
      this.prisma.transaction.findMany({
        where: { type: 'PAYMENT_QR' },
        select: { id: true, status: true, fiatAmount: true, metadata: true },
      }),
      this.prisma.ledgerEntry.findMany({
        where: { type: 'CREDIT', txHash: { not: null } },
        select: { id: true, txHash: true, reference: true, metadata: true },
      }),
      this.prisma.ledgerEntry.findMany({
        where: {
          OR: [
            { reference: { startsWith: 'hold:' } },
            { reference: { startsWith: 'settle:' } },
            { reference: { startsWith: 'release:' } },
          ],
        },
        select: { reference: true },
      }),
      this.prisma.ledgerEntry.findMany({
        where: { reference: { startsWith: 'pool:' } },
        select: { type: true, amount: true, metadata: true, reference: true },
      }),
    ]);

    const mismatches: Array<{
      entityId: string;
      type: string;
      expected: string;
      actual: string;
      traceId: string | null;
    }> = [];

    // 1) on-chain deposits ↔ ledger credits by txHash
    const depositsWithHash = allDeposits.filter((d) => !!d.txHash);
    const depByHash = new Map(depositsWithHash.map((d) => [d.txHash as string, d]));
    const ledByHash = new Map(ledgerCredits.filter((l) => !!l.txHash).map((l) => [l.txHash as string, l]));

    for (const dep of depositsWithHash) {
      if (!ledByHash.has(dep.txHash as string)) {
        mismatches.push({
          entityId: dep.id,
          type: 'DEPOSIT_LEDGER_MISSING',
          expected: `ledger credit for txHash=${dep.txHash}`,
          actual: 'not found',
          traceId: ((dep.metadata as any)?.traceId as string) || null,
        });
      }
    }

    for (const led of ledgerCredits) {
      if (!led.txHash) continue;
      if (!depByHash.has(led.txHash)) {
        mismatches.push({
          entityId: led.id,
          type: 'LEDGER_DEPOSIT_MISSING',
          expected: `deposit tx for txHash=${led.txHash}`,
          actual: `ledger credit exists (${led.reference})`,
          traceId: ((led.metadata as any)?.traceId as string) || null,
        });
      }
    }

    // 2) payments ↔ settlement status by paymentId/payoutRef
    const holdSet = new Set(paymentLedgerRefs.filter(r => r.reference.startsWith('hold:')).map(r => r.reference.replace('hold:', '')));
    const settleSet = new Set(paymentLedgerRefs.filter(r => r.reference.startsWith('settle:')).map(r => r.reference.replace('settle:', '')));
    const releaseSet = new Set(paymentLedgerRefs.filter(r => r.reference.startsWith('release:')).map(r => r.reference.replace('release:', '')));

    for (const payment of allPayments) {
      const md: any = payment.metadata || {};
      const traceId: string | null = md.traceId || null;
      const payoutRef = md.providerTxId || md.fiatTxId || null;

      const hasHold = holdSet.has(payment.id);
      const hasSettle = settleSet.has(payment.id);
      const hasRelease = releaseSet.has(payment.id);

      if (payment.status === 'COMPLETED' && (!hasSettle || !payoutRef)) {
        mismatches.push({
          entityId: payment.id,
          type: 'PAYMENT_SETTLEMENT_INCOMPLETE',
          expected: 'COMPLETED requires settle entry + payoutRef',
          actual: `settle=${hasSettle}, payoutRef=${Boolean(payoutRef)}`,
          traceId,
        });
      }

      if ((payment.status === 'FAILED' || payment.status === 'CANCELLED') && hasHold && !hasRelease) {
        mismatches.push({
          entityId: payment.id,
          type: 'PAYMENT_RELEASE_MISSING',
          expected: `${payment.status} with HOLD requires RELEASE`,
          actual: `hold=${hasHold}, release=${hasRelease}`,
          traceId,
        });
      }

      if ((payment.status === 'DEBIT_RESERVED' || payment.status === 'PROCESSING') && !hasHold) {
        mismatches.push({
          entityId: payment.id,
          type: 'PAYMENT_HOLD_MISSING',
          expected: `${payment.status} requires HOLD`,
          actual: 'HOLD not found',
          traceId,
        });
      }
    }

    // 3) pool movements ↔ payouts sum
    const payouts = allPayments.filter((p) => {
      const md: any = p.metadata || {};
      return Boolean(md.providerTxId || md.fiatTxId);
    });
    const payoutsSum = payouts.reduce((acc, p) => acc + Number(p.fiatAmount || 0), 0);

    let poolComparison: any = {
      status: 'N/A',
      reason: 'pool movements are not tracked in ledger (reference startsWith pool:)',
    };

    if (poolEntries.length > 0) {
      const poolDebit = poolEntries
        .filter((e) => e.type === 'DEBIT')
        .reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const poolDrift = Math.abs(poolDebit - payoutsSum);
      poolComparison = {
        status: 'CHECKED',
        poolDebit,
        payoutsSum,
        drift: poolDrift,
      };

      if (poolDrift > 0) {
        mismatches.push({
          entityId: 'pool',
          type: 'POOL_PAYOUT_DRIFT',
          expected: `pool debit ~= payouts sum (${payoutsSum.toFixed(2)})`,
          actual: `pool debit=${poolDebit.toFixed(2)}`,
          traceId: null,
        });
      }
    }

    const checkedEntities = depositsWithHash.length + allPayments.length + (poolEntries.length > 0 ? 1 : 0);
    const driftRatio = checkedEntities > 0 ? mismatches.length / checkedEntities : 0;
    const driftExceeded = driftRatio > driftThreshold;

    const traceIds = Array.from(new Set(mismatches.map(m => m.traceId).filter(Boolean))) as string[];
    if (driftExceeded) {
      this.logger.error(
        `ALERT_RECONCILIATION_DRIFT mismatches=${mismatches.length} checked=${checkedEntities} ratio=${driftRatio.toFixed(6)} threshold=${driftThreshold} traceIds=${traceIds.join(',')}`,
      );
    }

    return {
      generatedAt: new Date().toISOString(),
      threshold: driftThreshold,
      drift: {
        mismatches: mismatches.length,
        checkedEntities,
        ratio: driftRatio,
        exceeded: driftExceeded,
      },
      totals: {
        deposits: allDeposits.length,
        payments: allPayments.length,
        payouts: payouts.length,
      },
      checks: {
        depositsVsLedger: {
          comparedDeposits: depositsWithHash.length,
          comparedLedgerCredits: ledgerCredits.length,
        },
        paymentsVsSettlement: {
          comparedPayments: allPayments.length,
        },
        poolVsPayouts: poolComparison,
      },
      mismatchList: mismatches,
      traceIds,
    };
  }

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
      this.prisma.transaction.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: parseInt(limit || '50'),
        skip: parseInt(offset || '0'),
        include: { user: { select: { id: true, telegramId: true, kycStatus: true } } },
      }),
      this.prisma.transaction.count({ where }),
    ]);

    return { payments, total, limit: parseInt(limit || '50'), offset: parseInt(offset || '0') };
  }

  @Get('payments/manual-review')
  @ApiOperation({ summary: 'Payments requiring manual review' })
  async manualReviewQueue() {
    const payments = await this.prisma.transaction.findMany({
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
    const payment = await this.prisma.transaction.findUnique({
      where: { id: paymentId },
      include: { user: { select: { id: true, telegramId: true, kycStatus: true } } },
    });

    if (!payment) return { error: 'Payment not found' };

    // Get all ledger entries related to this payment
    const ledgerEntries = await this.prisma.ledgerEntry.findMany({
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
    const auditRaw = await this.redis.lrange(`audit:admin:${paymentId}`, 0, -1);
    const adminActions = auditRaw.map(r => JSON.parse(r));

    // Get webhook history
    const webhookRaw = await this.redis.lrange('audit:webhooks', 0, -1);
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
    @Request() req: any,
    @Param('id') paymentId: string,
    @Body() body: { reason: string; fiatTxId?: string },
  ) {
    const adminId = req.user.id;
    const traceId = req.traceId;
    const payment = await this.prisma.transaction.findUnique({ where: { id: paymentId } });
    if (!payment) return { error: 'Not found' };
    if (payment.status === 'COMPLETED') return { error: 'Already settled' };

    await this.prisma.$transaction(async (tx) => {
      // Update transaction
      await tx.transaction.update({
        where: { id: paymentId },
        data: {
          status: 'COMPLETED',
          metadata: {
            ...(payment.metadata as any || {}),
            manuallySettled: true,
            settledBy: adminId,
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
            metadata: { subtype: 'SETTLE', manual: true, adminId, traceId, reason: body.reason },
          },
        }).catch(() => {});
      }
    });

    await this.auditAction(paymentId, 'MARK_SETTLED', { adminId, traceId, reason: body.reason, fiatTxId: body.fiatTxId });
    this.logger.log(`[Admin][trace:${traceId || 'n/a'}] ${adminId} marked ${paymentId} as SETTLED. Reason: ${body.reason}`);

    return { status: 'settled', paymentId };
  }

  @Post('payments/:id/reverse')
  @ApiOperation({ summary: 'Manually reverse a payment (return funds to user)' })
  async reversePayment(
    @Request() req: any,
    @Param('id') paymentId: string,
    @Body() body: { reason: string },
  ) {
    const adminId = req.user.id;
    const traceId = req.traceId;
    const payment = await this.prisma.transaction.findUnique({ where: { id: paymentId } });
    if (!payment) return { error: 'Not found' };
    if (payment.status === 'COMPLETED') return { error: 'Cannot reverse settled payment' };
    if (payment.status === 'CANCELLED') return { error: 'Already reversed' };

    await this.prisma.$transaction(async (tx) => {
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
            metadata: { subtype: 'RELEASE', manual: true, adminId, traceId, reason: body.reason },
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
            reversedBy: adminId,
            reversedReason: body.reason,
            reversedAt: new Date().toISOString(),
          },
        },
      });
    });

    // Invalidate balance cache
    await this.redis.del(`balance:${payment.userId}:*`).catch(() => {});

    await this.auditAction(paymentId, 'REVERSE', { adminId, traceId, reason: body.reason });
    this.logger.log(`[Admin][trace:${traceId || 'n/a'}] ${adminId} reversed ${paymentId}. Reason: ${body.reason}`);

    return { status: 'reversed', paymentId };
  }

  // ============ ALERTS & MONITORING ============

  @Get('alerts')
  @ApiOperation({ summary: 'Current system alerts' })
  async getAlerts() {
    const alerts: { severity: string; type: string; message: string; count?: number }[] = [];

    // 1. Drift check
    const reconcileStr = await this.redis.get('reconciliation:hourly:latest');
    if (reconcileStr) {
      const reconcile = JSON.parse(reconcileStr);
      if (reconcile.status === 'DRIFT') {
        alerts.push({ severity: 'CRITICAL', type: 'LEDGER_DRIFT', message: `Ledger drift detected at ${reconcile.timestamp}` });
      }
    }

    // 2. Stuck PROCESSING
    const stuckProcessing = await this.prisma.transaction.count({
      where: { status: 'PROCESSING', updatedAt: { lt: new Date(Date.now() - 3600_000) } },
    });
    if (stuckProcessing > 0) {
      alerts.push({ severity: 'HIGH', type: 'STUCK_PROCESSING', message: `${stuckProcessing} transactions stuck in PROCESSING > 1h`, count: stuckProcessing });
    }

    // 3. Manual review spike
    const manualReview = await this.prisma.transaction.count({
      where: { status: 'FAILED', metadata: { path: ['needsManualReview'], equals: true } },
    });
    if (manualReview > 5) {
      alerts.push({ severity: 'HIGH', type: 'MANUAL_REVIEW_SPIKE', message: `${manualReview} payments in MANUAL_REVIEW queue`, count: manualReview });
    } else if (manualReview > 0) {
      alerts.push({ severity: 'MEDIUM', type: 'MANUAL_REVIEW', message: `${manualReview} payments need review`, count: manualReview });
    }

    // 4. Pool low
    const poolStr = await this.redis.get('fiat_pool:balance');
    if (poolStr) {
      const pool = parseFloat(poolStr);
      if (pool < 10000) {
        alerts.push({ severity: 'HIGH', type: 'POOL_LOW', message: `Fiat pool low: ${pool.toFixed(0)} RUB` });
      }
    }

    // 5. Stale pending deposits
    const stalePending = await this.prisma.transaction.count({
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
      this.prisma.user.count(),
      this.prisma.transaction.count({ where: { type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] } } }),
      this.prisma.transaction.count({ where: { type: 'DEPOSIT' } }),
      this.prisma.transaction.count({ where: { status: 'COMPLETED', type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] } } }),
      this.prisma.transaction.count({ where: { status: 'FAILED' } }),
    ]);

    const totalVolume = await this.prisma.transaction.aggregate({
      where: { status: 'COMPLETED', type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] } },
      _sum: { fiatAmount: true },
    });

    const reconcile = await this.redis.get('reconciliation:hourly:latest');
    const poolBalance = await this.redis.get('fiat_pool:balance');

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
    const raw = await this.redis.lrange(`audit:admin:${paymentId}`, 0, -1);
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
    await this.redis.lpush(`audit:admin:${paymentId}`, JSON.stringify(entry));
    await this.redis.lpush('audit:admin:all', JSON.stringify(entry));
    await this.redis.ltrim('audit:admin:all', 0, 9999);
  }
}
