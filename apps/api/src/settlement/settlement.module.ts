import { Module } from '@nestjs/common';
import { SettlementService } from './settlement.service';
import { SettlementController } from './settlement.controller';
import { LedgerService } from '../wallet/ledger.service';
import { AuditService } from '../common/audit.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  providers: [SettlementService, LedgerService, AuditService, PrismaService, RedisService],
  controllers: [SettlementController],
  exports: [SettlementService],
})
export class SettlementModule {}
