/**
 * Settlement Service
 *
 * Orchestrates payouts through the adapter layer.
 * Handles: create → track → confirm/fail → ledger update
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  getPayoutProvider,
  CreatePayoutRequest,
  PayoutResult,
  PayoutStatus,
  PayoutMethod,
  WebhookPayload,
} from './settlement-adapter';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://:cw_redis_2026@localhost:6379');

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);

  /**
   * Execute a payout via the configured provider.
   * Idempotent by paymentId.
   */
  async executePayout(paymentId: string, amount: number, method: PayoutMethod, recipient: string): Promise<PayoutResult> {
    const provider = getPayoutProvider();

    // Idempotency check in our DB
    const existing = await prisma.transaction.findUnique({ where: { id: paymentId } });
    if (existing && ['COMPLETED', 'CANCELLED'].includes(existing.status)) {
      this.logger.warn(`Payout ${paymentId} already terminal: ${existing.status}`);
      return {
        providerTxId: (existing.metadata as any)?.providerTxId || '',
        status: existing.status === 'COMPLETED' ? PayoutStatus.COMPLETED : PayoutStatus.CANCELLED,
        amount,
      };
    }

    const req: CreatePayoutRequest = {
      paymentId,
      amount,
      method,
      recipient,
      description: `CryptoWallet payout ${paymentId}`,
    };

    const result = await provider.createPayout(req);

    // Store provider reference
    await prisma.transaction.update({
      where: { id: paymentId },
      data: {
        metadata: {
          ...(existing?.metadata as any || {}),
          providerTxId: result.providerTxId,
          providerName: provider.name,
          providerFee: result.fee,
          payoutMethod: method,
        },
      },
    }).catch(() => {});

    this.logger.log(`Payout ${paymentId}: ${result.status} via ${provider.name} (${result.providerTxId})`);
    return result;
  }

  /**
   * Poll provider for payout status (fallback when webhooks are delayed).
   */
  async pollStatus(paymentId: string, providerTxId: string): Promise<PayoutResult> {
    const provider = getPayoutProvider();
    return provider.getStatus(providerTxId);
  }

  /**
   * Get current fiat pool balance from provider.
   */
  async getPoolBalance(): Promise<number | null> {
    const provider = getPayoutProvider();
    if (!provider.getPoolBalance) return null;

    const balance = await provider.getPoolBalance();
    // Cache it
    await redis.set('fiat_pool:balance', balance.toString(), 'EX', 300); // 5 min TTL
    return balance;
  }

  /**
   * Health check the active provider.
   */
  async healthCheck(): Promise<{ provider: string; healthy: boolean }> {
    const provider = getPayoutProvider();
    const healthy = await provider.healthCheck().catch(() => false);
    return { provider: provider.name, healthy };
  }
}
