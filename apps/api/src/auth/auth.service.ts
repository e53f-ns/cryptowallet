import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma.service';
import { TelegramService } from './telegram.service';
import { WalletService } from '../wallet/wallet.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly telegram: TelegramService,
    private readonly wallet: WalletService,
  ) {}

  async authenticateTelegram(initData: string) {
    // Валидация initData от Telegram
    const telegramUser = this.telegram.validateInitData(initData);
    if (!telegramUser) {
      throw new UnauthorizedException('Невалидные данные Telegram');
    }

    // Ищем или создаём пользователя
    let user = await this.prisma.user.findUnique({
      where: { telegramId: String(telegramUser.id) },
    });

    const isNew = !user;

    if (!user) {
      user = await this.prisma.user.create({
        data: {
          telegramId: String(telegramUser.id),
        },
      });

      // Создаём лимиты для нового пользователя
      await this.prisma.userLimit.create({
        data: {
          userId: user.id,
          dailyReset: new Date(),
          monthlyReset: new Date(),
        },
      });

      // Генерируем адреса кошельков (TRON_USDT + TON)
      // Выполняется асинхронно, не блокирует auth response
      this.wallet.initializeWallets(user.id).catch(err => {
        this.logger.error(`Failed to initialize wallets for ${user.id}: ${err.message}`);
      });
    }

    // Генерируем токены
    const tokens = this.generateTokens(user.id);

    return {
      ...tokens,
      user: {
        id: user.id,
        telegramId: user.telegramId,
        kycStatus: user.kycStatus,
        hasPin: !!user.pinHash,
        referralCode: user.referralCode,
      },
      isNew,
    };
  }

  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwt.verify(refreshToken, {
        secret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });

      if (!user || user.isBlocked) {
        throw new UnauthorizedException();
      }

      return this.generateTokens(user.id);
    } catch {
      throw new UnauthorizedException('Невалидный refresh token');
    }
  }

  private generateTokens(userId: string) {
    const payload = { sub: userId };

    return {
      accessToken: this.jwt.sign(payload),
      refreshToken: this.jwt.sign(payload, {
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
      }),
    };
  }
}
