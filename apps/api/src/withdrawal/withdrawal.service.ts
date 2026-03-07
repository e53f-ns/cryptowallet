import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from '../wallet/ledger.service';
import { PinService } from '../auth/pin.service';
import { v4 as uuid } from 'uuid';

const RATE_LOCK_TTL = 30;
const FEE_PERCENT = 1.5; // 1.5% withdrawal fee
const FEE_FIXED_RUB = 50; // 50 RUB fixed fee
const MIN_WITHDRAWAL_RUB = 500;
const MAX_WITHDRAWAL_RUB = 300_000; // Full KYC

interface WithdrawalMethod {
  type: 'CARD' | 'SBP';
  details: string; // card number or phone
  bankName?: string;
}

@Injectable()
export class WithdrawalService {
  private readonly logger = new Logger(WithdrawalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ledger: LedgerService,
    private readonly pinService: PinService,
  ) {}

  /**
   * Get available withdrawal methods and limits for user
   */
  async getMethods(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');
    if (user.isBlocked) throw new ForbiddenException('Account blocked');

    // KYC required for withdrawal
    if (user.kycLevel === 0) {
      return {
        available: false,
        reason: 'Для вывода средств необходимо пройти KYC',
        methods: [],
        limits: null,
      };
    }

    const limits = this.getLimits(user.kycLevel);

    // Get user's saved withdrawal methods
    const savedMethods = await this.prisma.withdrawalMethod.findMany({
      where: { userId },
      orderBy: { lastUsed: 'desc' },
    });

    return {
      available: true,
      methods: [
        { type: 'SBP', label: 'СБП (по номеру телефона)', icon: '📱', fee: `${FEE_PERCENT}% + ${FEE_FIXED_RUB}₽`, minAmount: MIN_WITHDRAWAL_RUB, estimatedTime: '1-5 мин' },
        { type: 'CARD', label: 'На банковскую карту', icon: '💳', fee: `${FEE_PERCENT}% + ${FEE_FIXED_RUB}₽`, minAmount: MIN_WITHDRAWAL_RUB, estimatedTime: '5-30 мин' },
      ],
      savedMethods: savedMethods.map(m => ({
        id: m.id,
        type: m.type,
        details: this.maskDetails(m.type as string, m.details),
        bankName: m.bankName,
        lastUsed: m.lastUsed,
      })),
      limits,
      fee: `${FEE_PERCENT}% + ${FEE_FIXED_RUB}₽`,
    };
  }

  /**
   * Preview withdrawal: calculate amounts, lock rate
   */
  async preview(userId: string, params: {
    amount: number; // in RUB
    network: string; // TRON_USDT or TON
    method: WithdrawalMethod;
  }) {
    const { amount, network, method } = params;
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');
    if (user.kycLevel === 0) throw new ForbiddenException('KYC required for withdrawals');

    if (amount < MIN_WITHDRAWAL_RUB) {
      throw new BadRequestException(`Минимальная сумма вывода: ${MIN_WITHDRAWAL_RUB} ₽`);
    }

    const limits = this.getLimits(user.kycLevel);
    if (amount > limits.perTx) {
      throw new BadRequestException(`Максимум на транзакцию: ${limits.perTx.toLocaleString()} ₽`);
    }

    // Get rate from Redis cache
    const rateStr = await this.redis.get(`rate:${network}_RUB`);
    const rateData = rateStr ? JSON.parse(rateStr) : null;
    const rate = rateData?.rawRate || (network === 'TON' ? 400 : 90);

    const fee = amount * (FEE_PERCENT / 100) + FEE_FIXED_RUB;
    const netAmount = amount - fee;
    const cryptoAmount = amount / rate; // total crypto to deduct
    const feeCrypto = fee / rate;

    // Check balance
    const wallet = await this.prisma.wallet.findFirst({
      where: { userId, network: network.toUpperCase() as any },
    });
    if (!wallet) throw new BadRequestException('Кошелёк не найден');

    const available = await this.ledger.getAvailableBalance(userId, wallet.id);
    if (available < cryptoAmount) {
      throw new BadRequestException(
        `Недостаточно средств. Нужно: ${cryptoAmount.toFixed(4)}, доступно: ${available.toFixed(4)}`,
      );
    }

    const withdrawalId = uuid();

    // Lock rate
    await this.redis.set(
      `withdrawal_rate:${withdrawalId}`,
      JSON.stringify({
        rate, cryptoAmount, feeCrypto, netAmount, fee,
        walletId: wallet.id, method,
      }),
      RATE_LOCK_TTL,
    );

    // Create pending withdrawal
    await this.prisma.transaction.create({
      data: {
        id: withdrawalId,
        userId,
        type: 'WITHDRAWAL',
        status: 'RATE_LOCKED',
        network: network.toUpperCase() as any,
        amount: cryptoAmount,
        fiatAmount: amount,
        fiatCurrency: 'RUB',
        exchangeRate: rate,
        fee: feeCrypto,
        recipient: this.maskDetails(method.type, method.details),
        metadata: { method: method.type, bankName: method.bankName },
      },
    });

    return {
      withdrawalId,
      fiatAmount: amount,
      fee,
      feePercent: `${FEE_PERCENT}%`,
      netAmount,
      cryptoAmount: cryptoAmount.toFixed(4),
      feeCrypto: feeCrypto.toFixed(4),
      rate: rate.toFixed(2),
      network,
      method: {
        type: method.type,
        details: this.maskDetails(method.type, method.details),
        bankName: method.bankName,
      },
      estimatedTime: method.type === 'SBP' ? '1-5 мин' : '5-30 мин',
      expiresIn: RATE_LOCK_TTL,
    };
  }

  /**
   * Confirm withdrawal: verify PIN, create HOLD, enqueue processing
   */
  async confirm(userId: string, withdrawalId: string, pin: string, idempotencyKey: string, traceId?: string) {
    // Idempotency
    const idemSet = await this.redis.setnx(`idem:${idempotencyKey}`, withdrawalId, 120);
    if (!idemSet) {
      throw new BadRequestException('Запрос уже обрабатывается');
    }

    // User lock
    const lockKey = `withdrawal_lock:${userId}`;
    const locked = await this.redis.setnx(lockKey, withdrawalId, 120);
    if (!locked) {
      await this.redis.del(`idem:${idempotencyKey}`);
      throw new BadRequestException('Другой вывод уже выполняется');
    }

    try {
      // Check rate lock
      const rateStr = await this.redis.get(`withdrawal_rate:${withdrawalId}`);
      if (!rateStr) {
        throw new BadRequestException('Курс истёк. Создайте новый запрос.');
      }
      const rateLock = JSON.parse(rateStr);

      // Verify PIN (required for withdrawals)
      let pinCheck;
      try {
        pinCheck = await this.pinService.verifyPin(userId, pin);
      } catch (e: any) {
        this.logger.warn(`[trace:${traceId || 'n/a'}][user:${userId}] withdrawal confirm rejected: PIN service error/lock: ${e?.message || 'unknown'}`);
        throw e;
      }

      if (!pinCheck.valid) {
        this.logger.warn(`[trace:${traceId || 'n/a'}][user:${userId}] withdrawal confirm rejected: invalid PIN, attemptsLeft=${pinCheck.attemptsLeft}`);
        throw new UnauthorizedException('Неверный PIN');
      }

      this.logger.log(`[trace:${traceId || 'n/a'}][user:${userId}] withdrawal confirm PIN verified`);

      // Create HOLD
      await this.ledger.hold({
        userId,
        walletId: rateLock.walletId,
        amount: rateLock.cryptoAmount,
        reference: `hold:withdrawal:${withdrawalId}`,
        metadata: { withdrawalId },
      });

      // Update status
      await this.prisma.transaction.update({
        where: { id: withdrawalId },
        data: { status: 'DEBIT_RESERVED' },
      });

      // Enqueue withdrawal processing
      await this.redis.set(`withdrawal_job:${withdrawalId}`, rateStr, 600);
      await this.redis.lpush('queue:withdrawal', withdrawalId);

      // Save method for future use
      await this.saveMethod(userId, rateLock.method);

      return {
        withdrawalId,
        status: 'DEBIT_RESERVED',
        estimatedTime: rateLock.method.type === 'SBP' ? '1-5 мин' : '5-30 мин',
      };
    } catch (error) {
      await this.redis.del(lockKey);
      await this.redis.del(`idem:${idempotencyKey}`);
      throw error;
    }
  }

  /**
   * Get withdrawal status
   */
  async getStatus(userId: string, withdrawalId: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { id: withdrawalId, userId, type: 'WITHDRAWAL' },
    });
    if (!tx) throw new BadRequestException('Вывод не найден');

    return {
      withdrawalId: tx.id,
      status: tx.status,
      fiatAmount: Number(tx.fiatAmount),
      cryptoAmount: tx.amount.toString(),
      fee: tx.fee?.toString(),
      recipient: tx.recipient,
      method: (tx.metadata as any)?.method,
      createdAt: tx.createdAt,
      completedAt: tx.status === 'COMPLETED' ? tx.updatedAt : null,
    };
  }

  // ==================== HELPERS ====================

  private getLimits(kycLevel: number) {
    const limits: Record<number, any> = {
      1: { perTx: 50_000, daily: 100_000, monthly: 500_000 },
      2: { perTx: 300_000, daily: 1_000_000, monthly: 5_000_000 },
    };
    return limits[kycLevel] || limits[1];
  }

  private maskDetails(type: string, details: string): string {
    if (type === 'CARD' && details.length >= 8) {
      return `•••• ${details.slice(-4)}`;
    }
    if (type === 'SBP' && details.length >= 4) {
      return `+7 ••• •••-${details.slice(-2)}-${details.slice(-4, -2)}`;
    }
    return details;
  }

  private async saveMethod(userId: string, method: WithdrawalMethod) {
    await this.prisma.withdrawalMethod.upsert({
      where: {
        userId_type_details: {
          userId,
          type: method.type,
          details: method.details,
        },
      },
      update: { lastUsed: new Date(), bankName: method.bankName },
      create: {
        userId,
        type: method.type,
        details: method.details,
        bankName: method.bankName,
        lastUsed: new Date(),
      },
    });
  }
}
