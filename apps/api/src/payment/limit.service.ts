import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

// Limits by KYC level (in RUB)
const LIMITS = {
  0: { perTx: 1_000, daily: 5_000, monthly: 15_000, dailyCount: 5 },      // No KYC
  1: { perTx: 50_000, daily: 150_000, monthly: 1_000_000, dailyCount: 20 }, // Basic KYC
  2: { perTx: 300_000, daily: 1_000_000, monthly: 10_000_000, dailyCount: 100 }, // Full KYC
};

// New account restriction (< 24h old)
const NEW_ACCOUNT_MAX_DAILY = 3_000;
const NEW_ACCOUNT_HOURS = 24;

// Fiat pool threshold
const POOL_LOW_THRESHOLD = 0.1; // 10%
const POOL_LOW_MAX_TX = 10_000;

@Injectable()
export class LimitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Pre-check: validate limits without consuming (for preview)
   */
  async preCheck(userId: string, fiatAmount: number): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { limits: true },
    });
    if (!user) throw new BadRequestException('Пользователь не найден');
    if (user.isBlocked) throw new ForbiddenException('Аккаунт заблокирован');

    const kycLevel = user.kycLevel as 0 | 1 | 2;
    const limits = LIMITS[kycLevel] || LIMITS[0];

    // Per-transaction limit
    if (fiatAmount > limits.perTx) {
      throw new BadRequestException(
        `Превышен лимит на транзакцию: ${limits.perTx.toLocaleString('ru-RU')} ₽. ` +
        (kycLevel < 2 ? 'Пройдите KYC для увеличения лимитов.' : ''),
      );
    }

    // New account check
    const accountAge = Date.now() - user.createdAt.getTime();
    if (accountAge < NEW_ACCOUNT_HOURS * 60 * 60 * 1000) {
      const todayUsed = await this.getTodayUsed(userId);
      if (todayUsed + fiatAmount > NEW_ACCOUNT_MAX_DAILY) {
        throw new BadRequestException(
          `Для новых аккаунтов лимит ${NEW_ACCOUNT_MAX_DAILY.toLocaleString('ru-RU')} ₽/день. Подождите 24 часа.`,
        );
      }
    }

    // Daily limit
    await this.checkDaily(userId, fiatAmount, limits);

    // Monthly limit
    await this.checkMonthly(userId, fiatAmount, limits);

    // Daily count
    await this.checkDailyCount(userId, limits);

    // Pool availability
    await this.checkPoolAvailability(fiatAmount);
  }

  /**
   * Full check: validate + consume limits (for confirm)
   */
  async check(userId: string, fiatAmount: number): Promise<void> {
    // Run all pre-checks first
    await this.preCheck(userId, fiatAmount);

    // Update usage (atomic via Redis for speed, reconcile from DB periodically)
    const today = this.todayKey();
    const month = this.monthKey();

    await this.redis.incrbyfloat(`daily_used:${userId}:${today}`, fiatAmount);
    await this.redis.expire(`daily_used:${userId}:${today}`, 86400);

    await this.redis.incrbyfloat(`monthly_used:${userId}:${month}`, fiatAmount);
    await this.redis.expire(`monthly_used:${userId}:${month}`, 86400 * 31);

    await this.redis.incr(`daily_count:${userId}:${today}`);
    await this.redis.expire(`daily_count:${userId}:${today}`, 86400);
  }

  /**
   * Release consumed limits (on payment reversal)
   */
  async release(userId: string, fiatAmount: number): Promise<void> {
    const today = this.todayKey();
    const month = this.monthKey();

    await this.redis.incrbyfloat(`daily_used:${userId}:${today}`, -fiatAmount);
    await this.redis.incrbyfloat(`monthly_used:${userId}:${month}`, -fiatAmount);
    // Don't decrement count — attempt was made
  }

  // ==================== PRIVATE ====================

  private async getTodayUsed(userId: string): Promise<number> {
    const val = await this.redis.get(`daily_used:${userId}:${this.todayKey()}`);
    return val ? parseFloat(val) : 0;
  }

  private async checkDaily(userId: string, amount: number, limits: typeof LIMITS[0]) {
    const used = await this.getTodayUsed(userId);
    if (used + amount > limits.daily) {
      throw new BadRequestException(
        `Дневной лимит: ${limits.daily.toLocaleString('ru-RU')} ₽. Использовано: ${used.toLocaleString('ru-RU')} ₽.`,
      );
    }
  }

  private async checkMonthly(userId: string, amount: number, limits: typeof LIMITS[0]) {
    const val = await this.redis.get(`monthly_used:${userId}:${this.monthKey()}`);
    const used = val ? parseFloat(val) : 0;
    if (used + amount > limits.monthly) {
      throw new BadRequestException(
        `Месячный лимит: ${limits.monthly.toLocaleString('ru-RU')} ₽. Использовано: ${used.toLocaleString('ru-RU')} ₽.`,
      );
    }
  }

  private async checkDailyCount(userId: string, limits: typeof LIMITS[0]) {
    const val = await this.redis.get(`daily_count:${userId}:${this.todayKey()}`);
    const count = val ? parseInt(val) : 0;
    if (count >= limits.dailyCount) {
      throw new BadRequestException(
        `Лимит платежей в день: ${limits.dailyCount}. Попробуйте завтра.`,
      );
    }
  }

  private async checkPoolAvailability(amount: number) {
    // Check fiat pool balance from Redis (updated by rebalance worker)
    const poolStr = await this.redis.get('fiat_pool:balance');
    const poolMax = await this.redis.get('fiat_pool:max');

    if (poolStr && poolMax) {
      const pool = parseFloat(poolStr);
      const max = parseFloat(poolMax);
      const ratio = pool / max;

      if (ratio < POOL_LOW_THRESHOLD && amount > POOL_LOW_MAX_TX) {
        throw new BadRequestException(
          'Сервис временно ограничен для крупных платежей. Попробуйте позже.',
        );
      }
    }
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  }

  private monthKey(): string {
    return new Date().toISOString().slice(0, 7); // YYYY-MM
  }
}
