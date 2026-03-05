import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { SettlementModule } from '../settlement/settlement.module';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  imports: [SettlementModule],
  controllers: [AdminController],
  providers: [PrismaService, RedisService],
})
export class AdminModule {}
