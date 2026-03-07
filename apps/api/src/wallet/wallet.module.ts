import { Module } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { LedgerService } from './ledger.service';
import { CryptoKeyService } from './crypto-key.service';
import { BalanceCheckerService } from './balance-checker.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [NotificationModule],
  controllers: [WalletController],
  providers: [
    WalletService,
    LedgerService,
    CryptoKeyService,
    BalanceCheckerService,
    PrismaService,
    RedisService,
  ],
  exports: [WalletService, LedgerService, CryptoKeyService],
})
export class WalletModule {}
