import { Module } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { RateController } from './rate.controller';
import { PaymentService } from './payment.service';
import { QrParserService } from './qr-parser.service';
import { LimitService } from './limit.service';
import { RateService } from './rate.service';
import { LedgerService } from '../wallet/ledger.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [PaymentController, RateController],
  providers: [
    PaymentService,
    QrParserService,
    LimitService,
    RateService,
    LedgerService,
    PrismaService,
    RedisService,
  ],
})
export class PaymentModule {}
