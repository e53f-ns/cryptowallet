import { Module } from '@nestjs/common';
import { TransferController } from './transfer.controller';
import { TransferService } from './transfer.service';
import { WalletModule } from '../wallet/wallet.module';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { PinService } from '../auth/pin.service';

@Module({
  imports: [WalletModule],
  controllers: [TransferController],
  providers: [TransferService, PrismaService, RedisService, PinService],
})
export class TransferModule {}
