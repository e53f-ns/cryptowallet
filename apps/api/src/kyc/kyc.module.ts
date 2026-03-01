import { Module } from '@nestjs/common';
import { KycController } from './kyc.controller';
import { KycService } from './kyc.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  controllers: [KycController],
  providers: [KycService, PrismaService, RedisService],
  exports: [KycService],
})
export class KycModule {}
