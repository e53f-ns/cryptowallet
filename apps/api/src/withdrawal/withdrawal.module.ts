import { Module } from '@nestjs/common';
import { WithdrawalController } from './withdrawal.controller';
import { WithdrawalService } from './withdrawal.service';
import { LedgerService } from '../wallet/ledger.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [WithdrawalController],
  providers: [WithdrawalService, LedgerService, PrismaService, RedisService],
})
export class WithdrawalModule {}
