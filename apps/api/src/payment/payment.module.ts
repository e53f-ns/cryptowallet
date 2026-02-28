import { Module } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { QrParserService } from './qr-parser.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

@Module({
  controllers: [PaymentController],
  providers: [PaymentService, QrParserService, PrismaService, RedisService],
})
export class PaymentModule {}
