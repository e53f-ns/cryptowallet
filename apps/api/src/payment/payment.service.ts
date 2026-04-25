import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { TxStatus, TxType, Network } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { QrParserService } from './qr-parser.service';
import { LedgerService } from '../wallet/ledger.service';
import { LimitService } from './limit.service';
import { RateService } from './rate.service';
import { PinService } from '../auth/pin.service';
import { v4 as uuid } from 'uuid';

const RATE_LOCK_TTL = 30;     // seconds
const HOLD_TTL = 60;          // seconds
const USER_LOCK_TTL = 60;     // seconds
const VELOCITY_WINDOW = 10;   // seconds
const VELOCITY_MAX = 3;       // max attempts in window

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly qrParser: QrParserService,
    private readonly ledger: LedgerService,
    private readonly limits: LimitService,
    private readonly rates: RateService,
    private readonly pinService: PinService,
  ) {}

  // ==================== PREVIEW ====================

  async createPreview(userId: string, qrData: string, payNetwork: string, traceId?: string) {
    // 1. Parse QR
    const parsed = this.qrParser.parse(qrData);
    if (!parsed.isValid || !parsed.amount) {
      throw new BadRequestException('Невалидный QR-код или сумма');
    }
    if (parsed.amount <= 0) {
      throw new BadRequestException('Некорректная сумма');
    }

    // 2. Check user not blocked
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.isBlocked) throw new ForbiddenException('Аккаунт заблокирован');

    // 3. Get wallet
    const wallet = await this.prisma.wallet.findFirst({
      where: { userId, network: payNetwork.toUpperCase() as any },
    });
    if (!wallet) throw new BadRequestException('Кошелёк не найден');

    // 4. Get rate + apply spread
    const { rate, spread } = await this.rates.getLockedRate(payNetwork);
    const fiatAmount = parsed.amount;
    const feePercent = spread;
    const feeFiat = fiatAmount * (feePercent / 100);
    const totalFiat = fiatAmount + feeFiat;
    const cryptoAmount = totalFiat / rate;
    const feeCrypto = feeFiat / rate;

    // 5. Check balance (available, excluding holds)
    const available = await this.ledger.getAvailableBalance(userId, wallet.id);
    if (available < cryptoAmount) {
      throw new BadRequestException(
        `Недостаточно средств. Нужно: ${cryptoAmount.toFixed(4)}, доступно: ${available.toFixed(4)}`,
      );
    }

    // 6. Pre-check limits (without consuming)
    await this.limits.preCheck(userId, fiatAmount);

    // 7. Create payment record
    const paymentId = uuid();
    await this.prisma.transaction.create({
      data: {
        id: paymentId,
        userId,
        type: TxType.PAYMENT_QR,
        status: TxStatus.RATE_LOCKED,
        network: payNetwork.toUpperCase() as Network,
        amount: cryptoAmount,
        fiatAmount,
        fiatCurrency: parsed.currency || 'RUB',
        exchangeRate: rate,
        fee: feeCrypto,
        recipient: parsed.recipient,
        qrData: parsed.raw,
        metadata: {
          spread: feePercent,
          rateSources: 'aggregated',
          traceId,
        },
      },
    });

    // 8. Lock rate in Redis
    await this.redis.set(
      `rate_lock:${paymentId}`,
      JSON.stringify({
        rate,
        pair: `${payNetwork}_RUB`,
        cryptoAmount,
        feeCrypto,
        fiatAmount,
        totalFiat,
        walletId: wallet.id,
        lockedAt: Date.now(),
        traceId,
      }),
      RATE_LOCK_TTL,
    );

    return {
      paymentId,
      fiatAmount,
      fiatCurrency: parsed.currency || 'RUB',
      cryptoAmount: cryptoAmount.toFixed(4),
      cryptoNetwork: payNetwork,
      rate: rate.toFixed(2),
      spread: `${feePercent.toFixed(2)}%`,
      fee: `${feeCrypto.toFixed(4)}`,
      totalCrypto: cryptoAmount.toFixed(4),
      recipient: parsed.recipient,
      expiresAt: new Date(Date.now() + RATE_LOCK_TTL * 1000).toISOString(),
      expiresIn: RATE_LOCK_TTL,
      traceId,
    };
  }

  // ==================== CONFIRM ====================

  async confirmPayment(
    userId: string,
    paymentId: string,
    pin: string,
    idempotencyKey: string,
    traceId?: string,
  ) {
    // 1. Idempotency check
    const idemKey = `idem:${idempotencyKey}`;
    const idemSet = await this.redis.setnx(idemKey, paymentId, HOLD_TTL + 30);
    if (!idemSet) {
      // Already processed with this key — return existing result
      const existing = await this.prisma.transaction.findUnique({
        where: { id: paymentId },
      });
      if (existing && existing.status !== TxStatus.RATE_LOCKED) {
        return {
          paymentId,
          status: existing.status,
          message: 'Платёж уже обрабатывается',
          traceId: (existing.metadata as any)?.traceId || traceId,
        };
      }
      throw new ConflictException('Платёж уже обрабатывается');
    }

    // 2. Acquire user payment lock (one payment at a time)
    const lockKey = `payment_lock:${userId}`;
    const lockAcquired = await this.redis.setnx(lockKey, paymentId, USER_LOCK_TTL);
    if (!lockAcquired) {
      await this.redis.del(idemKey);
      throw new ConflictException('Другой платёж уже выполняется');
    }

    try {
      // 3. Velocity check
      await this.checkVelocity(userId);

      // 4. Verify rate lock still exists
      const rateLockStr = await this.redis.get(`rate_lock:${paymentId}`);
      if (!rateLockStr) {
        await this.updatePaymentStatus(paymentId, TxStatus.CANCELLED);
        throw new BadRequestException('Курс истёк. Пересканируйте QR.');
      }
      const rateLock = JSON.parse(rateLockStr);

      // 5. Verify PIN (required for debit-reserve)
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user || user.isBlocked) throw new ForbiddenException('Аккаунт заблокирован');

      let pinCheck;
      try {
        pinCheck = await this.pinService.verifyPin(userId, pin);
      } catch (e: any) {
        this.logger.warn(`[trace:${traceId || 'n/a'}][user:${userId}] payment confirm rejected: PIN service error/lock: ${e?.message || 'unknown'}`);
        throw e;
      }
      if (!pinCheck.valid) {
        this.logger.warn(`[trace:${traceId || 'n/a'}][user:${userId}] payment confirm rejected: invalid PIN, attemptsLeft=${pinCheck.attemptsLeft}`);
        throw new UnauthorizedException('Неверный PIN');
      }
      this.logger.log(`[trace:${traceId || 'n/a'}][user:${userId}] payment confirm PIN verified`);

      // 6. Check limits (consuming)
      await this.limits.check(userId, rateLock.fiatAmount);

      // 7. Create HOLD in ledger (atomic)
      const holdResult = await this.ledger.hold({
        userId,
        walletId: rateLock.walletId,
        amount: rateLock.cryptoAmount,
        reference: `hold:${paymentId}`,
        metadata: {
          paymentId,
          fiatAmount: rateLock.fiatAmount,
          rate: rateLock.rate,
          traceId: rateLock.traceId || traceId,
        },
      });

      if (holdResult.isDuplicate) {
        return { paymentId, status: 'DEBIT_RESERVED', message: 'Уже зарезервировано', traceId: rateLock.traceId || traceId };
      }

      // 8. Update payment status
      await this.updatePaymentStatus(paymentId, TxStatus.DEBIT_RESERVED);

      // 9. Enqueue settlement job
      await this.redis.set(
        `settlement:${paymentId}`,
        JSON.stringify({
          paymentId,
          userId,
          walletId: rateLock.walletId,
          fiatAmount: rateLock.fiatAmount,
          cryptoAmount: rateLock.cryptoAmount,
          feeCrypto: rateLock.feeCrypto,
          recipient: (await this.prisma.transaction.findUnique({ where: { id: paymentId } }))?.recipient,
          rate: rateLock.rate,
          enqueuedAt: Date.now(),
          retryCount: 0,
          traceId: rateLock.traceId || traceId,
        }),
        HOLD_TTL + 300, // keep longer than hold for settlement retries
      );

      // Push to P2C settlement queue
      await this.redis.lpush('payment.created', paymentId);

      return {
        paymentId,
        status: 'DEBIT_RESERVED',
        estimatedCompletion: 5,
        traceId: rateLock.traceId || traceId,
      };
    } catch (error) {
      // Release user lock on error
      await this.redis.del(lockKey);
      await this.redis.del(idemKey);
      throw error;
    }
  }

  // ==================== STATUS ====================

  async getPaymentStatus(userId: string, paymentId: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { id: paymentId, userId },
    });
    if (!tx) throw new BadRequestException('Платёж не найден');

    return {
      paymentId: tx.id,
      status: tx.status,
      fiatAmount: Number(tx.fiatAmount),
      cryptoAmount: tx.amount.toString(),
      recipient: tx.recipient,
      settledAt: tx.status === 'COMPLETED' ? tx.updatedAt?.toISOString() : null,
      failureReason: tx.status === 'FAILED' ? (tx.metadata as any)?.failureReason : null,
      txHash: tx.txHash,
      traceId: (tx.metadata as any)?.traceId,
    };
  }

  // ==================== HELPERS ====================

  private async checkVelocity(userId: string) {
    const key = `velocity:${userId}`;
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, VELOCITY_WINDOW);
    }
    if (count > VELOCITY_MAX) {
      throw new BadRequestException(
        'Слишком много попыток. Подождите 5 минут.',
      );
    }
  }

  private async updatePaymentStatus(paymentId: string, status: TxStatus) {
    await this.prisma.transaction.update({
      where: { id: paymentId },
      data: { status },
    });
  }
}
