import { Module, forwardRef } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TronService } from './tron.service';
import { DepositWatcherService } from './deposit-watcher.service';
import { WalletModule } from '../wallet/wallet.module';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  imports: [ScheduleModule.forRoot(), forwardRef(() => WalletModule)],
  providers: [TronService, DepositWatcherService, PrismaService, RedisService],
  exports: [TronService],
})
export class BlockchainModule {}
