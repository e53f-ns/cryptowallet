import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from '../wallet/ledger.service';
import { TronService } from '../blockchain/tron.service';
import { VaultService } from '../vault/vault.service';

@Injectable()
export class WithdrawalProcessorService {
  private readonly logger = new Logger(WithdrawalProcessorService.name);
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ledger: LedgerService,
    private readonly tron: TronService,
    private readonly vault: VaultService,
  ) {}

  @Cron(CronExpression.EVERY_10_SECONDS)
  async processQueue() {
    if (this.processing) return;
    if (!this.tron.isAvailable()) return;
    this.processing = true;

    try {
      const withdrawalId = await this.redis.rpop('queue:withdrawal');
      if (!withdrawalId) return;

      await this.processWithdrawal(withdrawalId);
    } catch (err) {
      this.logger.error(`Queue processing error: ${(err as Error).message}`);
    } finally {
      this.processing = false;
    }
  }

  private async processWithdrawal(withdrawalId: string) {
    this.logger.log(`Processing withdrawal ${withdrawalId}`);

    const jobStr = await this.redis.get(`withdrawal_job:${withdrawalId}`);
    if (!jobStr) {
      this.logger.warn(`No job data for withdrawal ${withdrawalId}`);
      return;
    }
    const job = JSON.parse(jobStr);

    const tx = await this.prisma.transaction.findUnique({
      where: { id: withdrawalId },
    });
    if (!tx || tx.status !== 'DEBIT_RESERVED') {
      this.logger.warn(`Withdrawal ${withdrawalId} not in DEBIT_RESERVED state`);
      return;
    }

    const wallet = await this.prisma.wallet.findUnique({
      where: { id: job.walletId },
    });
    if (!wallet) {
      await this.failWithdrawal(withdrawalId, tx.userId, job, 'Wallet not found');
      return;
    }

    try {
      await this.prisma.transaction.update({
        where: { id: withdrawalId },
        data: { status: 'PROCESSING' },
      });

      // 1. Build unsigned transaction
      const unsignedTx = await this.tron.buildUsdtTransfer(
        wallet.address,
        tx.recipient!,
        Number(tx.amount),
      );

      // 2. Sign via Vault (private key never in app memory)
      const txRawData = Buffer.from(
        JSON.stringify(unsignedTx.raw_data),
      ).toString('hex');
      const vaultKeyName =
        (wallet.metadata as any)?.vaultKeyName || `wallet-${wallet.id}`;
      const { signature } = await this.vault.signTransaction(
        vaultKeyName,
        txRawData,
      );

      // 3. Attach signature to transaction
      const signedTx = {
        ...unsignedTx,
        signature: [signature],
      };

      // 4. Broadcast
      const result = await this.tron.broadcastTransaction(signedTx);

      if (!result.success) {
        await this.failWithdrawal(withdrawalId, tx.userId, job, 'Broadcast failed');
        return;
      }

      // 5. Settle the ledger hold
      await this.ledger.settle({
        userId: tx.userId,
        walletId: wallet.id,
        amount: Number(tx.amount),
        feeAmount: Number(tx.fee || 0),
        reference: `settle:withdrawal:${withdrawalId}`,
        feeReference: `fee:withdrawal:${withdrawalId}`,
        holdReference: `hold:withdrawal:${withdrawalId}`,
        metadata: { withdrawalId, txHash: result.txHash },
      });

      // 6. Update transaction with txHash and COMPLETED status
      await this.prisma.transaction.update({
        where: { id: withdrawalId },
        data: {
          txHash: result.txHash,
          status: 'COMPLETED',
        },
      });

      // Cleanup Redis keys
      await this.redis.del(`withdrawal_job:${withdrawalId}`);
      await this.redis.del(`withdrawal_lock:${tx.userId}`);

      this.logger.log(`Withdrawal ${withdrawalId} completed: ${result.txHash}`);
    } catch (err) {
      this.logger.error(
        `Withdrawal ${withdrawalId} failed: ${(err as Error).message}`,
      );
      await this.failWithdrawal(
        withdrawalId,
        tx.userId,
        job,
        (err as Error).message,
      );
    }
  }

  private async failWithdrawal(
    withdrawalId: string,
    userId: string,
    job: any,
    reason: string,
  ) {
    this.logger.error(`Withdrawal ${withdrawalId} failed: ${reason}`);

    try {
      await this.ledger.release({
        userId,
        walletId: job.walletId,
        amount: job.cryptoAmount,
        reference: `release:withdrawal:${withdrawalId}`,
        holdReference: `hold:withdrawal:${withdrawalId}`,
      });
    } catch (e) {
      this.logger.error(
        `Failed to release hold for ${withdrawalId}: ${(e as Error).message}`,
      );
    }

    const current = await this.prisma.transaction.findUnique({
      where: { id: withdrawalId },
    });

    await this.prisma.transaction.update({
      where: { id: withdrawalId },
      data: {
        status: 'FAILED',
        metadata: {
          ...((current?.metadata as any) || {}),
          failReason: reason,
        },
      },
    });

    await this.redis.del(`withdrawal_job:${withdrawalId}`);
    await this.redis.del(`withdrawal_lock:${userId}`);
  }
}
