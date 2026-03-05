import { Module } from '@nestjs/common';
import { SettlementService } from './settlement.service';
import { SettlementController } from './settlement.controller';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  providers: [SettlementService, PrismaService, RedisService],
  controllers: [SettlementController],
  exports: [SettlementService],
})
export class SettlementModule {}
