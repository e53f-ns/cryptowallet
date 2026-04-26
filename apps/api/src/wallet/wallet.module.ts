import { Module, forwardRef } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { LedgerService } from './ledger.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { RateService } from '../payment/rate.service';
import { BlockchainModule } from '../blockchain/blockchain.module';

@Module({
  imports: [forwardRef(() => BlockchainModule)],
  controllers: [WalletController],
  providers: [WalletService, LedgerService, PrismaService, RedisService, RateService],
  exports: [WalletService, LedgerService],
})
export class WalletModule {}
