import { Module } from '@nestjs/common';
import { WithdrawalController } from './withdrawal.controller';
import { WithdrawalService } from './withdrawal.service';
import { WithdrawalProcessorService } from './withdrawal-processor.service';
import { LedgerService } from '../wallet/ledger.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { AuthModule } from '../auth/auth.module';
import { BlockchainModule } from '../blockchain/blockchain.module';

@Module({
  imports: [AuthModule, BlockchainModule],
  controllers: [WithdrawalController],
  providers: [
    WithdrawalService,
    WithdrawalProcessorService,
    LedgerService,
    PrismaService,
    RedisService,
  ],
})
export class WithdrawalModule {}
