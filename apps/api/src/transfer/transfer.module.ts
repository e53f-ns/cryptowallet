import { Module } from '@nestjs/common';
import { TransferController } from './transfer.controller';
import { TransferService } from './transfer.service';
import { WalletModule } from '../wallet/wallet.module';
import { PrismaService } from '../common/prisma.service';

@Module({
  imports: [WalletModule],
  controllers: [TransferController],
  providers: [TransferService, PrismaService],
})
export class TransferModule {}
