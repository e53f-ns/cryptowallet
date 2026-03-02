import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PinService } from './pin.service';
import { TelegramService } from './telegram.service';
import { JwtStrategy } from './jwt.strategy';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN || '15m' },
    }),
    WalletModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PinService,
    TelegramService,
    JwtStrategy,
    PrismaService,
    RedisService,
  ],
  exports: [AuthService, PinService],
})
export class AuthModule {}
