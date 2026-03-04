import {
  Injectable,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { Prisma } from '@prisma/client';

const BALANCE_CACHE_TTL = 10; // seconds

@Injectable()
export class LedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private async withWalletTx<T>(
    userId: string,
    walletId: string,
    handler: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const lockKey = `${userId}:${walletId}`;

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          // Prevent concurrent balance races on same wallet.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
          return handler(tx);
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error: any) {
        // Prisma serialization failure
        if (error?.code === 'P2034' && attempt < 4) {
          continue;
        }
        throw error;
      }
    }

    throw new ConflictException('Ledger transaction retries exhausted');
  }

  /**
   * Credit (зачисление) — идемпотентно по reference
   * Returns the new balance or null if duplicate
   */
  async credit(params: {
    userId: string;
    walletId: string;
    amount: number;
    reference: string;
    txHash?: string;
    metadata?: any;
  }): Promise<{ balance: number; isDuplicate: boolean }> {
    const { userId, walletId, amount, reference, txHash, metadata } = params;

    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    try {
      // Atomic: get current balance + insert ledger entry in one transaction
      const result = await this.withWalletTx(userId, walletId, async (tx) => {
        // Get current balance from last entry
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });

        const currentBalance = lastEntry
          ? Number(lastEntry.balance)
          : 0;
        const newBalance = currentBalance + amount;

        // Insert ledger entry (unique reference = idempotency)
        const entry = await tx.ledgerEntry.create({
          data: {
            userId,
            walletId,
            type: 'CREDIT',
            amount: new Prisma.Decimal(amount),
            balance: new Prisma.Decimal(newBalance),
            reference,
            txHash,
            metadata: metadata || undefined,
          },
        });

        return { balance: newBalance, entryId: entry.id };
      });

      // Invalidate cache
      await this.invalidateBalanceCache(userId, walletId);

      return { balance: result.balance, isDuplicate: false };
    } catch (error: any) {
      // Unique constraint violation = duplicate reference = idempotent
      if (error.code === 'P2002' && error.meta?.target?.includes('reference')) {
        const balance = await this.getBalance(userId, walletId);
        return { balance, isDuplicate: true };
      }
      throw error;
    }
  }

  /**
   * Debit (списание) — идемпотентно по reference
   */
  async debit(params: {
    userId: string;
    walletId: string;
    amount: number;
    reference: string;
    txHash?: string;
    metadata?: any;
  }): Promise<{ balance: number; isDuplicate: boolean }> {
    const { userId, walletId, amount, reference, txHash, metadata } = params;

    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    try {
      const result = await this.withWalletTx(userId, walletId, async (tx) => {
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });

        const currentBalance = lastEntry
          ? Number(lastEntry.balance)
          : 0;

        if (currentBalance < amount) {
          throw new BadRequestException(
            `Insufficient balance. Have: ${currentBalance}, need: ${amount}`,
          );
        }

        if (currentBalance - amount < 0) {
          throw new ConflictException('Invariant violation: negative balance');
        }

        const newBalance = currentBalance - amount;

        await tx.ledgerEntry.create({
          data: {
            userId,
            walletId,
            type: 'DEBIT',
            amount: new Prisma.Decimal(amount),
            balance: new Prisma.Decimal(newBalance),
            reference,
            txHash,
            metadata: metadata || undefined,
          },
        });

        return { balance: newBalance };
      });

      await this.invalidateBalanceCache(userId, walletId);

      return { balance: result.balance, isDuplicate: false };
    } catch (error: any) {
      if (error.code === 'P2002' && error.meta?.target?.includes('reference')) {
        const balance = await this.getBalance(userId, walletId);
        return { balance, isDuplicate: true };
      }
      throw error;
    }
  }

  /**
   * Get balance (cached)
   */
  async getBalance(userId: string, walletId: string): Promise<number> {
    const cacheKey = `balance:${userId}:${walletId}`;
    const cached = await this.redis.get(cacheKey);
    if (cached !== null) return Number(cached);

    const lastEntry = await this.prisma.ledgerEntry.findFirst({
      where: { userId, walletId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { balance: true },
    });

    const balance = lastEntry ? Number(lastEntry.balance) : 0;
    await this.redis.set(cacheKey, String(balance), BALANCE_CACHE_TTL);

    return balance;
  }

  /**
   * HOLD (reserve funds for payment) — idempotent by reference
   */
  async hold(params: {
    userId: string;
    walletId: string;
    amount: number;
    reference: string;
    metadata?: any;
  }): Promise<{ balance: number; availableBalance: number; isDuplicate: boolean }> {
    const { userId, walletId, amount, reference, metadata } = params;

    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    try {
      const result = await this.withWalletTx(userId, walletId, async (tx) => {
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });

        const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;

        // Check available balance (excluding existing holds)
        const activeHolds = await tx.ledgerEntry.aggregate({
          where: {
            userId,
            walletId,
            type: 'DEBIT',
            metadata: { path: ['subtype'], equals: 'HOLD' },
          },
          _sum: { amount: true },
        });
        const activeReleases = await tx.ledgerEntry.aggregate({
          where: {
            userId,
            walletId,
            type: 'CREDIT',
            metadata: { path: ['subtype'], equals: 'RELEASE' },
          },
          _sum: { amount: true },
        });

        const holdTotal = Number(activeHolds._sum.amount || 0) - Number(activeReleases._sum.amount || 0);
        const available = currentBalance - holdTotal;

        if (available < amount) {
          throw new BadRequestException(
            `Insufficient available balance. Available: ${available.toFixed(4)}, need: ${amount}`,
          );
        }

        const newBalance = currentBalance - amount;
        if (newBalance < 0) {
          throw new ConflictException('Invariant violation: negative balance');
        }

        await tx.ledgerEntry.create({
          data: {
            userId,
            walletId,
            type: 'DEBIT',
            amount: new Prisma.Decimal(amount),
            balance: new Prisma.Decimal(newBalance),
            reference,
            metadata: { subtype: 'HOLD', ...(metadata || {}) },
          },
        });

        return { balance: newBalance, availableBalance: available - amount };
      });

      await this.invalidateBalanceCache(userId, walletId);
      return { ...result, isDuplicate: false };
    } catch (error: any) {
      if (error.code === 'P2002' && error.meta?.target?.includes('reference')) {
        const balance = await this.getBalance(userId, walletId);
        const available = await this.getAvailableBalance(userId, walletId);
        return { balance, availableBalance: available, isDuplicate: true };
      }
      throw error;
    }
  }

  /**
   * RELEASE (undo a hold — on timeout/failure)
   */
  async release(params: {
    userId: string;
    walletId: string;
    amount: number;
    reference: string;
    holdReference: string;
    metadata?: any;
  }): Promise<{ balance: number; isDuplicate: boolean }> {
    const { userId, walletId, amount, reference, metadata } = params;

    try {
      const result = await this.withWalletTx(userId, walletId, async (tx) => {
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });

        const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;
        const newBalance = currentBalance + amount;

        await tx.ledgerEntry.create({
          data: {
            userId,
            walletId,
            type: 'CREDIT',
            amount: new Prisma.Decimal(amount),
            balance: new Prisma.Decimal(newBalance),
            reference,
            metadata: { subtype: 'RELEASE', ...(metadata || {}) },
          },
        });

        return { balance: newBalance };
      });

      await this.invalidateBalanceCache(userId, walletId);
      return { ...result, isDuplicate: false };
    } catch (error: any) {
      if (error.code === 'P2002' && error.meta?.target?.includes('reference')) {
        const balance = await this.getBalance(userId, walletId);
        return { balance, isDuplicate: true };
      }
      throw error;
    }
  }

  /**
   * SETTLE (finalize a hold — convert HOLD to permanent DEBIT)
   */
  async settle(params: {
    userId: string;
    walletId: string;
    amount: number;
    feeAmount: number;
    reference: string;
    feeReference: string;
    holdReference: string;
    metadata?: any;
  }): Promise<{ balance: number; isDuplicate: boolean }> {
    // Settlement doesn't change balance (HOLD already deducted)
    // We just record the SETTLE + FEE entries for audit trail
    const { userId, walletId, amount, feeAmount, reference, feeReference, metadata } = params;

    try {
      await this.withWalletTx(userId, walletId, async (tx) => {
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });
        const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;

        // Settle entry (audit — balance unchanged since hold already deducted)
        await tx.ledgerEntry.create({
          data: {
            userId, walletId,
            type: 'DEBIT',
            amount: new Prisma.Decimal(0), // no additional deduction
            balance: new Prisma.Decimal(currentBalance),
            reference,
            metadata: { subtype: 'SETTLE', originalAmount: amount, ...(metadata || {}) },
          },
        });

        // Fee entry (audit)
        if (feeAmount > 0) {
          await tx.ledgerEntry.create({
            data: {
              userId, walletId,
              type: 'DEBIT',
              amount: new Prisma.Decimal(0),
              balance: new Prisma.Decimal(currentBalance),
              reference: feeReference,
              metadata: { subtype: 'FEE', feeAmount, ...(metadata || {}) },
            },
          });
        }
      });

      return { balance: await this.getBalance(userId, walletId), isDuplicate: false };
    } catch (error: any) {
      if (error.code === 'P2002') {
        return { balance: await this.getBalance(userId, walletId), isDuplicate: true };
      }
      throw error;
    }
  }

  /**
   * Get available balance (total balance minus active holds)
   */
  async getAvailableBalance(userId: string, walletId: string): Promise<number> {
    const balance = await this.getBalance(userId, walletId);
    // Active holds are already deducted from running balance
    // But releases restore them — so available = current running balance
    return balance;
  }

  /**
   * Get full balance from ledger (source of truth, no cache)
   */
  async getVerifiedBalance(userId: string, walletId: string): Promise<number> {
    const result = await this.prisma.ledgerEntry.aggregate({
      where: { userId, walletId },
      _sum: { amount: true },
    });

    // Alternative: compute from credits - debits
    const credits = await this.prisma.ledgerEntry.aggregate({
      where: { userId, walletId, type: 'CREDIT' },
      _sum: { amount: true },
    });
    const debits = await this.prisma.ledgerEntry.aggregate({
      where: { userId, walletId, type: 'DEBIT' },
      _sum: { amount: true },
    });

    return (
      Number(credits._sum.amount || 0) - Number(debits._sum.amount || 0)
    );
  }

  private async invalidateBalanceCache(userId: string, walletId: string) {
    await this.redis.del(`balance:${userId}:${walletId}`);
  }
}
