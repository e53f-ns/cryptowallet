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
      const result = await this.prisma.$transaction(async (tx) => {
        // Get current balance from last entry
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: { createdAt: 'desc' },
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
      const result = await this.prisma.$transaction(async (tx) => {
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId },
          orderBy: { createdAt: 'desc' },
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
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });

    const balance = lastEntry ? Number(lastEntry.balance) : 0;
    await this.redis.set(cacheKey, String(balance), BALANCE_CACHE_TTL);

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
