import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

const MAX_PIN_ATTEMPTS = 5;
const BASE_LOCK_DURATION_SEC = 60; // 1 minute base lockout

@Injectable()
export class PinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async setupPin(userId: string, pin: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Пользователь не найден');

    const salt = await bcrypt.genSalt(12);
    const hash = await bcrypt.hash(pin, salt);

    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash: hash, pinSalt: salt, pinAttempts: 0, pinLockedAt: null },
    });

    return { success: true, message: 'PIN установлен' };
  }

  async verifyPin(userId: string, pin: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Пользователь не найден');
    if (!user.pinHash) throw new BadRequestException('PIN не установлен');

    const attemptsKey = `pin_attempts:${userId}`;
    const lockKey = `pin_lock:${userId}`;
    const lockoutsKey = `pin_lockouts:${userId}`;

    // Check Redis-based lock (exponential backoff)
    const lockTtl = await this.redis.get(lockKey);
    if (lockTtl) {
      const remainingSec = parseInt(lockTtl, 10);
      throw new ForbiddenException(
        `PIN заблокирован. Попробуйте через ${remainingSec} сек.`,
      );
    }

    // Проверяем PIN
    const isValid = await bcrypt.compare(pin, user.pinHash);

    if (!isValid) {
      const attempts = await this.redis.incr(attemptsKey);
      if (attempts === 1) await this.redis.expire(attemptsKey, 3600);

      if (attempts >= MAX_PIN_ATTEMPTS) {
        // Exponential backoff: 1min, 2min, 4min, 8min, 16min...
        const lockoutsStr = await this.redis.get(lockoutsKey);
        const lockoutCount = lockoutsStr ? parseInt(lockoutsStr, 10) : 0;
        const lockDuration = BASE_LOCK_DURATION_SEC * Math.pow(2, lockoutCount);
        const cappedDuration = Math.min(lockDuration, 3600); // cap at 1 hour

        await this.redis.set(lockKey, String(cappedDuration), cappedDuration);
        await this.redis.incr(lockoutsKey);
        await this.redis.expire(lockoutsKey, 86400); // track lockouts for 24h
        await this.redis.del(attemptsKey);

        // Also update DB for consistency
        await this.prisma.user.update({
          where: { id: userId },
          data: { pinAttempts: MAX_PIN_ATTEMPTS, pinLockedAt: new Date() },
        });

        return {
          valid: false,
          attemptsLeft: 0,
          locked: true,
          lockDuration: cappedDuration,
        };
      }

      await this.prisma.user.update({
        where: { id: userId },
        data: { pinAttempts: attempts },
      });

      return {
        valid: false,
        attemptsLeft: Math.max(0, MAX_PIN_ATTEMPTS - attempts),
        locked: false,
      };
    }

    // PIN верный — сбрасываем все счётчики
    await this.redis.del(attemptsKey);
    await this.redis.del(lockoutsKey);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinAttempts: 0, pinLockedAt: null },
    });

    return { valid: true, attemptsLeft: MAX_PIN_ATTEMPTS };
  }
}
