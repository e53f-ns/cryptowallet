import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_DURATION_MS = 5 * 60 * 1000; // 5 минут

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

    // Проверяем блокировку
    if (user.pinLockedAt) {
      const lockExpiry = new Date(user.pinLockedAt.getTime() + PIN_LOCK_DURATION_MS);
      if (new Date() < lockExpiry) {
        const remainingSec = Math.ceil((lockExpiry.getTime() - Date.now()) / 1000);
        throw new ForbiddenException(
          `PIN заблокирован. Попробуйте через ${remainingSec} сек.`,
        );
      }
      // Блокировка истекла — сбрасываем
      await this.prisma.user.update({
        where: { id: userId },
        data: { pinAttempts: 0, pinLockedAt: null },
      });
    }

    // Проверяем PIN
    const isValid = await bcrypt.compare(pin, user.pinHash);

    if (!isValid) {
      const attempts = user.pinAttempts + 1;
      const updateData: any = { pinAttempts: attempts };

      if (attempts >= MAX_PIN_ATTEMPTS) {
        updateData.pinLockedAt = new Date();
      }

      await this.prisma.user.update({
        where: { id: userId },
        data: updateData,
      });

      return {
        valid: false,
        attemptsLeft: Math.max(0, MAX_PIN_ATTEMPTS - attempts),
        locked: attempts >= MAX_PIN_ATTEMPTS,
      };
    }

    // PIN верный — сбрасываем счётчик
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinAttempts: 0, pinLockedAt: null },
    });

    return { valid: true, attemptsLeft: MAX_PIN_ATTEMPTS };
  }
}
