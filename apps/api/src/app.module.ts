import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { WalletModule } from './wallet/wallet.module';
import { PaymentModule } from './payment/payment.module';
import { KycModule } from './kyc/kyc.module';
import { WithdrawalModule } from './withdrawal/withdrawal.module';
import { ReferralModule } from './referral/referral.module';
import { VaultModule } from './vault/vault.module';
import { SettlementModule } from './settlement/settlement.module';
import { AdminModule } from './admin/admin.module';
import { HealthModule } from './health/health.module';
import { P2cModule } from './p2c/p2c.module';
import { BlockchainModule } from './blockchain/blockchain.module';
import { TransferModule } from './transfer/transfer.module';
import { RedisService } from './common/redis.service';
import { RateLimitGuard } from './common/guards/rate-limit.guard';

@Module({
  imports: [VaultModule, AuthModule, WalletModule, PaymentModule, KycModule, WithdrawalModule, ReferralModule, SettlementModule, AdminModule, HealthModule, P2cModule, BlockchainModule, TransferModule],
  providers: [
    RedisService,
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
  ],
})
export class AppModule {}
