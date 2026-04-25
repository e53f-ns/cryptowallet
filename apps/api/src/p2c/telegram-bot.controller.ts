/**
 * P2C Settlement — Telegram Bot Webhook
 *
 * Flow:
 *   /confirm_{orderId}
 *     → settle USDT for user (LedgerEntry audit)
 *     → credit USDT to counterparty
 *     → Transaction → COMPLETED
 *     → notify user via Telegram
 *
 *   /decline_{orderId}
 *     → re-enqueue for next counterparty (up to MAX_ATTEMPTS)
 *     → or release hold and fail order
 */

import {
  Controller, Post, Req, Res, Headers, Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from '../wallet/ledger.service';
import { CounterpartyMatchService } from './counterparty-match.service';
import { TelegramBotService } from './telegram-bot.service';

const MAX_MATCH_ATTEMPTS = Number(process.env.MAX_COUNTERPARTY_MATCH_ATTEMPTS || 3);

@ApiTags('P2C Bot')
@Controller('webhook')
export class TelegramBotController {
  private readonly logger = new Logger(TelegramBotController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ledger: LedgerService,
    private readonly match: CounterpartyMatchService,
    private readonly bot: TelegramBotService,
  ) {}

  @Post('tg-bot')
  @ApiOperation({ summary: 'Telegram Bot webhook for counterparty /confirm and /decline commands' })
  async handleUpdate(
    @Req() req: Request,
    @Res() res: Response,
    @Headers('x-telegram-bot-api-secret-token') secret: string,
  ) {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expectedSecret || secret !== expectedSecret) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Respond immediately — Telegram requires fast 200
    res.status(200).json({ ok: true });

    const update = req.body;
    const text: string = update?.message?.text?.trim() || '';
    const fromId = String(update?.message?.from?.id || '');
    const chatId = String(update?.message?.chat?.id || fromId);

    this.logger.log(`[Bot] Update from ${fromId}: ${text}`);

    try {
      if (text.startsWith('/confirm_')) {
        await this.handleConfirm(text.slice(9).trim(), fromId, chatId);
      } else if (text.startsWith('/decline_')) {
        await this.handleDecline(text.slice(9).trim(), fromId, chatId);
      }
    } catch (err: any) {
      this.logger.error(`[Bot] Error processing update: ${err.message}`);
    }
  }

  // ─── CONFIRM ───────────────────────────────────────────────────────────────

  private async handleConfirm(orderId: string, fromTelegramId: string, chatId: string) {
    this.logger.log(`[Bot] /confirm_${orderId} from ${fromTelegramId}`);

    const order = await this.prisma.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order) {
      await this.bot.sendMessage(chatId, '❌ Заказ не найден.');
      return;
    }
    if (order.status === 'CONFIRMED') {
      await this.bot.sendMessage(chatId, '✅ Заказ уже подтверждён.');
      return;
    }
    if (!['PENDING', 'MATCHED'].includes(order.status)) {
      await this.bot.sendMessage(chatId, `❌ Заказ в статусе ${order.status}, подтверждение невозможно.`);
      return;
    }

    const task = await this.prisma.counterpartyTask.findFirst({
      where: { orderId, status: 'SENT' },
      include: { counterparty: true },
    });
    if (!task || task.counterparty.telegramId !== fromTelegramId) {
      await this.bot.sendMessage(chatId, '❌ У вас нет прав на этот заказ.');
      return;
    }

    const tx = await this.prisma.transaction.findUnique({ where: { id: order.transactionId } });
    if (!tx) {
      await this.bot.sendMessage(chatId, '❌ Транзакция не найдена.');
      return;
    }

    const holdEntry = await this.prisma.ledgerEntry.findFirst({
      where: { reference: `hold:${tx.id}` },
    });
    if (!holdEntry) {
      this.logger.error(`[Bot] No hold entry for tx ${tx.id}`);
      await this.bot.sendMessage(chatId, '❌ Ошибка: hold не найден.');
      return;
    }

    await this.prisma.$transaction(async (prismaTx) => {
      const lastEntry = await prismaTx.ledgerEntry.findFirst({
        where: { userId: tx.userId, walletId: holdEntry.walletId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { balance: true },
      });

      await prismaTx.ledgerEntry.create({
        data: {
          userId: tx.userId,
          walletId: holdEntry.walletId,
          type: 'DEBIT',
          amount: 0, // balance already deducted by HOLD; this entry is audit-trail only
          balance: Number(lastEntry?.balance || 0),
          reference: `p2c:settle:${tx.id}`,
          metadata: {
            subtype: 'SETTLE',
            orderId,
            counterpartyTaskId: task.id,
            settledAt: new Date().toISOString(),
          },
        },
      });

      await prismaTx.counterpartyTask.update({
        where: { id: task.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      await prismaTx.paymentOrder.update({
        where: { id: orderId },
        data: { status: 'CONFIRMED' },
      });
      await prismaTx.transaction.update({
        where: { id: tx.id },
        data: { status: 'COMPLETED' },
      });
      // Credit counterparty USDT — inside transaction for atomicity
      await prismaTx.counterparty.update({
        where: { id: task.counterpartyId },
        data: { balanceUsdt: { increment: Number(tx.amount) } },
      });
    });

    this.logger.log(`[Bot] ✅ Order ${orderId} CONFIRMED — USDT credited to ${task.counterpartyId}`);

    await this.bot.sendMessage(
      chatId,
      `✅ Подтверждено!\n💰 Зачислено: <b>${Number(tx.amount).toFixed(4)} USDT</b>`,
    );

    const user = await this.prisma.user.findUnique({ where: { id: tx.userId } });
    if (user?.telegramId) {
      await this.bot.sendMessage(
        user.telegramId,
        `✅ Платёж выполнен!\n💵 ${Number(tx.fiatAmount)} ₽ → <b>${Number(tx.amount).toFixed(4)} USDT</b>\nСпасибо за использование RightWallet 🚀`,
      );
    }
  }

  // ─── DECLINE ───────────────────────────────────────────────────────────────

  private async handleDecline(orderId: string, fromTelegramId: string, chatId: string) {
    this.logger.log(`[Bot] /decline_${orderId} from ${fromTelegramId}`);

    const order = await this.prisma.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order || !['PENDING', 'MATCHED'].includes(order.status)) {
      await this.bot.sendMessage(chatId, '❌ Заказ не найден или уже завершён.');
      return;
    }

    const task = await this.prisma.counterpartyTask.findFirst({
      where: { orderId, status: 'SENT' },
      include: { counterparty: true },
    });
    if (!task || task.counterparty.telegramId !== fromTelegramId) {
      await this.bot.sendMessage(chatId, '❌ У вас нет прав на этот заказ.');
      return;
    }

    const tx = await this.prisma.transaction.findUnique({ where: { id: order.transactionId } });

    await this.prisma.$transaction(async (prismaTx) => {
      await prismaTx.counterpartyTask.update({
        where: { id: task.id },
        data: { status: 'FAILED', completedAt: new Date() },
      });
      if (tx?.fiatAmount) {
        await prismaTx.counterparty.update({
          where: { id: task.counterpartyId },
          data: { usedTodayRub: { decrement: Number(tx.fiatAmount) } },
        });
      }
    });

    const newAttempts = order.matchAttempts + 1;

    if (newAttempts >= MAX_MATCH_ATTEMPTS) {
      await this.prisma.paymentOrder.update({
        where: { id: orderId },
        data: { status: 'FAILED', matchAttempts: newAttempts },
      });
      await this.prisma.transaction.update({
        where: { id: order.transactionId },
        data: {
          status: 'CANCELLED',
          metadata: { failureReason: 'No counterparty available after max attempts' },
        },
      });
      await this.releaseHold(order.transactionId);

      const user = tx && await this.prisma.user.findUnique({ where: { id: tx.userId } });
      if (user?.telegramId) {
        await this.bot.sendMessage(
          user.telegramId,
          '❌ К сожалению, не удалось найти контрагента. Средства возвращены.',
        );
      }
      this.logger.log(`[Bot] Order ${orderId} FAILED after ${newAttempts} attempts`);
    } else {
      await this.prisma.paymentOrder.update({
        where: { id: orderId },
        data: { status: 'PENDING', matchAttempts: newAttempts, counterpartyId: null },
      });
      await this.redis.lpush('payment.created', order.transactionId);
      this.logger.log(`[Bot] Order ${orderId} declined, re-enqueued (attempt ${newAttempts}/${MAX_MATCH_ATTEMPTS})`);
    }

    await this.bot.sendMessage(chatId, '↩️ Заказ отклонён.');
  }

  // ─── HELPERS ───────────────────────────────────────────────────────────────

  private async releaseHold(transactionId: string) {
    const holdEntry = await this.prisma.ledgerEntry.findFirst({
      where: { reference: `hold:${transactionId}` },
    });
    if (!holdEntry) return;

    const lastEntry = await this.prisma.ledgerEntry.findFirst({
      where: { userId: holdEntry.userId, walletId: holdEntry.walletId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { balance: true },
    });

    await this.prisma.ledgerEntry.create({
      data: {
        userId: holdEntry.userId,
        walletId: holdEntry.walletId,
        type: 'CREDIT',
        amount: Number(holdEntry.amount),
        balance: Number(lastEntry?.balance || 0) + Number(holdEntry.amount),
        reference: `p2c:release:${transactionId}`,
        metadata: { subtype: 'RELEASE', reason: 'P2C no counterparty', transactionId },
      },
    });
    this.logger.log(`[Bot] Hold released for tx ${transactionId}`);
  }
}
