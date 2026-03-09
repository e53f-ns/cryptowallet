import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { WalletModule } from './wallet/wallet.module';
import { PaymentModule } from './payment/payment.module';
import { KycModule } from './kyc/kyc.module';
import { WithdrawalModule } from './withdrawal/withdrawal.module';
import { ReferralModule } from './referral/referral.module';
import { VaultModule } from './vault/vault.module';
import { SettlementModule } from './settlement/settlement.module';
import { AdminModule } from './admin/admin.module';
import { NotificationModule } from './notification/notification.module';
import { UserModule } from './user/user.module';
import { NewsModule } from './news/news.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 3 },
      { name: 'medium', ttl: 10000, limit: 20 },
      { name: 'long', ttl: 60000, limit: 100 },
    ]),
    HealthModule,
    VaultModule,
    AuthModule,
    WalletModule,
    PaymentModule,
    KycModule,
    WithdrawalModule,
    ReferralModule,
    SettlementModule,
    AdminModule,
    NotificationModule,
    UserModule,
    NewsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
