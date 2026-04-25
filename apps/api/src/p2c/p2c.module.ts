import { Module } from '@nestjs/common';
import { TelegramBotController } from './telegram-bot.controller';
import { TelegramBotService } from './telegram-bot.service';
import { CounterpartyMatchService } from './counterparty-match.service';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from '../wallet/ledger.service';

@Module({
  controllers: [TelegramBotController],
  providers: [
    TelegramBotService,
    CounterpartyMatchService,
    PrismaService,
    RedisService,
    LedgerService,
  ],
  exports: [TelegramBotService, CounterpartyMatchService],
})
export class P2cModule {}
