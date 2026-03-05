import { Module } from '@nestjs/common';
import { SettlementService } from './settlement.service';
import { SettlementController } from './settlement.controller';
import { LedgerService } from '../wallet/ledger.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  providers: [SettlementService, LedgerService, PrismaService, RedisService],
  controllers: [SettlementController],
  exports: [SettlementService],
})
export class SettlementModule {}
