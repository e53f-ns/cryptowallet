import { Module } from '@nestjs/common';
import { ReferralController } from './referral.controller';
import { ReferralService } from './referral.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  controllers: [ReferralController],
  providers: [ReferralService, PrismaService, RedisService],
  exports: [ReferralService],
})
export class ReferralModule {}
