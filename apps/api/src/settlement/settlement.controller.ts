/**
 * Settlement Controller
 *
 * Includes: Webhook Gateway
 * - Signature verification
 * - Deduplication (Redis SETNX)
 * - Replay protection (timestamp check)
 * - Idempotent processing
 * - Full audit trail
 */

import { Controller, Post, Get, Req, Res, HttpStatus, Logger, RawBodyRequest } from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { getPayoutProvider, PayoutStatus, WebhookPayload } from './settlement-adapter';
import { SettlementService } from './settlement.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

const MAX_WEBHOOK_AGE_MS = 300_000; // 5 minutes replay window
const WEBHOOK_DEDUPE_TTL_SEC = 60 * 60 * 24 * 2; // 48h

@ApiTags('Settlement')
@Controller('webhook')
export class SettlementController {
  private readonly logger = new Logger(SettlementController.name);

  constructor(
    private readonly settlementService: SettlementService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Webhook Gateway — receives callbacks from payout providers.
   *
   * Security layers:
   * 1. Signature verification (HMAC-SHA256)
   * 2. Replay protection (timestamp < 5 min)
   * 3. Deduplication (Redis SETNX with 24h TTL)
   * 4. Idempotent processing (DB check)
   */
  @Post('bank')
  @ApiOperation({ summary: 'Bank payout webhook (signature-protected)' })
  async handleBankWebhook(@Req() req: RawBodyRequest<Request>, @Res() res: Response) {
    const startTime = Date.now();
    const webhookId = req.headers['x-webhook-id'] as string || `wh_${Date.now()}`;
    const timestamp = req.headers['x-webhook-timestamp'] as string;
    const traceId = (req.headers['x-trace-id'] as string) || `wh-${webhookId}`;

    res.setHeader('x-trace-id', traceId);
    this.logger.log(`[Webhook][trace:${traceId}] Received: ${webhookId}`);

    try {
      // 1. Signature verification
      const provider = getPayoutProvider();
      const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      const headers = Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k, String(v)])
      );

      if (!provider.verifySignature(headers, rawBody)) {
        this.logger.warn(`[Webhook][trace:${traceId}] Invalid signature: ${webhookId}`);
        await this.auditWebhook(webhookId, 'REJECTED', 'Invalid signature', req.body);
        return res.status(HttpStatus.UNAUTHORIZED).json({ error: 'Invalid signature' });
      }

      // 2. Parse webhook payload
      const payload = await provider.parseWebhook(headers, req.body);
      if (!payload) {
        this.logger.warn(`[Webhook][trace:${traceId}] Unparseable: ${webhookId}`);
        await this.auditWebhook(webhookId, 'PARSE_ERROR', null, req.body);
        return res.status(HttpStatus.BAD_REQUEST).json({ error: 'Cannot parse webhook' });
      }

      // 3. Replay protection (header or payload timestamp, drift <= 5 min)
      const tsSeconds = Number(timestamp || payload.eventTimestamp || 0);
      const webhookTime = tsSeconds * 1000;
      const driftMs = Math.abs(Date.now() - webhookTime);
      if (!tsSeconds || isNaN(webhookTime) || driftMs > MAX_WEBHOOK_AGE_MS) {
        this.logger.warn(`[Webhook][trace:${traceId}] Replay rejected: ${webhookId} drift=${driftMs}ms eventId=${payload.eventId}`);
        await this.auditWebhook(webhookId, 'REJECTED', 'Replay protection', req.body, payload);
        return res.status(HttpStatus.BAD_REQUEST).json({ error: 'Webhook timestamp outside replay window' });
      }

      // 4. Deduplication by provider event identity (not by external header id)
      const dedupeKey = `webhook:event:${provider.name}:${payload.eventId}`;
      const isNew = await this.redis.setnx(dedupeKey, '1', WEBHOOK_DEDUPE_TTL_SEC);
      if (!isNew) {
        this.logger.log(`[Webhook][trace:${traceId}] Duplicate ignored: eventId=${payload.eventId}`);
        await this.auditWebhook(webhookId, 'DUPLICATE', null, req.body, payload);
        return res.status(HttpStatus.OK).json({ status: 'duplicate' });
      }

      // 5. Process
      await this.processWebhookPayload(payload, webhookId, traceId);

      await this.auditWebhook(webhookId, 'PROCESSED', null, req.body, payload);
      this.logger.log(`[Webhook][trace:${traceId}] Processed: eventId=${payload.eventId} ${payload.status} (${Date.now() - startTime}ms)`);

      return res.status(HttpStatus.OK).json({ status: 'ok' });
    } catch (err: any) {
      this.logger.error(`[Webhook] Error: ${webhookId}: ${err.message}`);
      await this.auditWebhook(webhookId, 'ERROR', err.message, req.body);
      // Return 200 to prevent provider retry storm — we'll handle via reconciliation
      return res.status(HttpStatus.OK).json({ status: 'error_acknowledged' });
    }
  }

  /**
   * Sumsub KYC webhook
   */
  @Post('kyc')
  @ApiOperation({ summary: 'KYC provider webhook (Sumsub)' })
  async handleKycWebhook(@Req() req: Request, @Res() res: Response) {
    const webhookId = `kyc_${Date.now()}`;
    const dedupeKey = `webhook:kyc:${req.body?.externalUserId}:${req.body?.reviewStatus}`;

    const isNew = await this.redis.setnx(dedupeKey, '1', 86400);
    if (!isNew) {
      return res.status(HttpStatus.OK).json({ status: 'duplicate' });
    }

    // TODO: Route to KycService.handleWebhook()
    this.logger.log(`[KYC Webhook] ${req.body?.externalUserId}: ${req.body?.reviewStatus}`);

    await this.auditWebhook(webhookId, 'PROCESSED', null, req.body);
    return res.status(HttpStatus.OK).json({ status: 'ok' });
  }

  /**
   * Health endpoint for settlement
   */
  @Get('settlement/health')
  @ApiOperation({ summary: 'Settlement provider health check' })
  async healthCheck() {
    return this.settlementService.healthCheck();
  }

  // ============ PRIVATE ============

  private async processWebhookPayload(payload: WebhookPayload, webhookId: string, traceId: string) {
    // Find our transaction by providerTxId
    const transaction = await this.prisma.transaction.findFirst({
      where: {
        metadata: { path: ['providerTxId'], equals: payload.providerTxId },
      },
    });

    if (!transaction) {
      this.logger.warn(`[Webhook] No matching transaction for providerTxId: ${payload.providerTxId}`);
      return;
    }

    // Skip if already terminal
    if (['COMPLETED', 'CANCELLED'].includes(transaction.status)) {
      this.logger.log(`[Webhook] Transaction ${transaction.id} already ${transaction.status}`);
      return;
    }

    // Update based on provider status
    if (payload.status === PayoutStatus.COMPLETED) {
      await this.prisma.transaction.update({
        where: { id: transaction.id },
        data: {
          status: 'COMPLETED',
          metadata: {
            ...(transaction.metadata as any || {}),
            webhookId,
            traceId,
            completedAt: payload.completedAt?.toISOString() || new Date().toISOString(),
            providerFee: payload.fee,
          },
        },
      });

      // Create SETTLE ledger entry
      const holdEntry = await this.prisma.ledgerEntry.findFirst({
        where: { reference: `hold:${transaction.id}` },
      });

      if (holdEntry) {
        const lastEntry = await this.prisma.ledgerEntry.findFirst({
          where: { userId: transaction.userId, walletId: holdEntry.walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });

        await this.prisma.ledgerEntry.create({
          data: {
            userId: transaction.userId,
            walletId: holdEntry.walletId,
            type: 'DEBIT',
            amount: 0,
            balance: Number(lastEntry?.balance || 0),
            reference: `settle:${transaction.id}`,
            metadata: {
              subtype: 'SETTLE',
              providerTxId: payload.providerTxId,
              webhookId,
              traceId,
            },
          },
        }).catch(() => {}); // Idempotent
      }

      // Invalidate balance cache
      if (holdEntry) {
        await this.redis.del(`balance:${transaction.userId}:${holdEntry.walletId}`).catch(() => {});
      }

    } else if (payload.status === PayoutStatus.FAILED) {
      // Reverse the hold
      await this.reverseViaWebhook(transaction, payload, webhookId, traceId);
    }
  }

  private async reverseViaWebhook(transaction: any, payload: WebhookPayload, webhookId: string, traceId: string) {
    const holdEntry = await this.prisma.ledgerEntry.findFirst({
      where: { reference: `hold:${transaction.id}` },
    });

    if (holdEntry) {
      const lastEntry = await this.prisma.ledgerEntry.findFirst({
        where: { userId: transaction.userId, walletId: holdEntry.walletId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { balance: true },
      });

      await this.prisma.ledgerEntry.create({
        data: {
          userId: transaction.userId,
          walletId: holdEntry.walletId,
          type: 'CREDIT',
          amount: Number(holdEntry.amount),
          balance: Number(lastEntry?.balance || 0) + Number(holdEntry.amount),
          reference: `release:${transaction.id}`,
          metadata: {
            subtype: 'RELEASE',
            reason: payload.errorMessage || 'Provider failure',
            webhookId,
            traceId,
          },
        },
      }).catch(() => {});
    }

    await this.prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: 'CANCELLED',
        metadata: {
          ...(transaction.metadata as any || {}),
          webhookId,
          traceId,
          failureReason: payload.errorMessage,
          errorCode: payload.errorCode,
        },
      },
    });
  }

  private async auditWebhook(
    webhookId: string, result: string, detail: string | null,
    rawPayload: any, parsed?: WebhookPayload,
  ) {
    await this.redis.lpush('audit:webhooks', JSON.stringify({
      webhookId,
      result,
      detail,
      providerTxId: parsed?.providerTxId,
      timestamp: new Date().toISOString(),
    }));
    await this.redis.ltrim('audit:webhooks', 0, 9999); // Keep last 10K
  }
}
