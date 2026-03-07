import { Module } from '@nestjs/common';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { TelegramBotService } from './telegram-bot.service';
import { PrismaService } from '../common/prisma.service';

@Module({
  controllers: [NotificationController],
  providers: [NotificationService, TelegramBotService, PrismaService],
  exports: [NotificationService, TelegramBotService],
})
export class NotificationModule {}
