# P2C Settlement Service Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Реализовать P2C Settlement — ядро механизма, где контрагент-человек делает СБП-перевод пользователю в обмен на USDT через Telegram Bot.

**Architecture:** `PaymentOrder` расширяет существующий `Transaction` (не дублирует поля). P2C worker читает Redis очередь `payment.created` (raw BRPOP, без BullMQ), находит контрагента, уведомляет через Telegram Bot API. Telegram webhook в API обрабатывает `/confirm_*` и `/decline_*` команды.

**Tech Stack:** NestJS 10, Prisma 5, ioredis 5, Telegram Bot API (native fetch), PostgreSQL, Redis

---

## Context: Existing code to NOT break

- `apps/api/src/payment/payment.service.ts` — createPreview + confirmPayment (работает)
- `apps/api/src/wallet/ledger.service.ts` — hold/debit/credit/settle (используем как есть)
- `apps/worker/src/settlement-worker.ts` — bank payout worker on `queue:settlement` (оставляем)
- `apps/api/src/auth/`, `wallet/`, `kyc/`, `referral/` — не трогать

## Context: Key conventions

- Prisma migrations через: `cd apps/api && npx prisma migrate dev --name <name>`
- После изменения schema обновить ОБА файла: `apps/api/prisma/schema.prisma` И `libs/prisma/schema.prisma`
- Redis: raw ioredis через `RedisService` (инжектируется в NestJS) или `new Redis(process.env.REDIS_URL)` в worker
- Все новые файлы в `apps/api/src/p2c/`
- Worker файлы в `apps/worker/src/`

---

## Task 1: Prisma Schema — 3 новые модели

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (append after ExchangeRate model)
- Modify: `libs/prisma/schema.prisma` (identical change)

**Step 1: Добавить модели в оба schema.prisma**

Добавить в конец (после `ExchangeRate` model) в **оба** файла:

```prisma
// ==================== P2C SETTLEMENT ====================

model Counterparty {
  id            String   @id @default(uuid())
  telegramId    String   @unique
  name          String
  isActive      Boolean  @default(true)
  dailyLimitRub Decimal  @default(50000)  @db.Decimal(20, 2)
  usedTodayRub  Decimal  @default(0)      @db.Decimal(20, 2)
  dailyResetAt  DateTime @default(now())
  balanceUsdt   Decimal  @default(0)      @db.Decimal(20, 8)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  paymentOrders PaymentOrder[]
  tasks         CounterpartyTask[]

  @@index([isActive])
}

model PaymentOrder {
  id             String             @id @default(uuid())
  transactionId  String             @unique        // ← ссылка на Transaction
  counterpartyId String?
  sbpRecipient   String
  matchAttempts  Int                @default(0)
  status         PaymentOrderStatus @default(PENDING)
  expiresAt      DateTime
  createdAt      DateTime           @default(now())
  updatedAt      DateTime           @updatedAt

  counterparty   Counterparty?      @relation(fields: [counterpartyId], references: [id])
  tasks          CounterpartyTask[]

  @@index([status])
  @@index([transactionId])
}

model CounterpartyTask {
  id             String                @id @default(uuid())
  orderId        String
  counterpartyId String
  status         CounterpartyTaskStatus @default(NEW)
  sentAt         DateTime?
  completedAt    DateTime?
  createdAt      DateTime              @default(now())

  order        PaymentOrder @relation(fields: [orderId],        references: [id])
  counterparty Counterparty @relation(fields: [counterpartyId], references: [id])

  @@index([orderId])
  @@index([counterpartyId])
  @@index([status, sentAt])
}

enum PaymentOrderStatus {
  PENDING
  MATCHED
  PAID
  CONFIRMED
  FAILED
  EXPIRED
}

enum CounterpartyTaskStatus {
  NEW
  SENT
  ACKNOWLEDGED
  COMPLETED
  FAILED
}
```

**Step 2: Запустить миграцию**

```bash
cd /path/to/cryptowallet/apps/api
npx prisma migrate dev --name add_p2c_tables
```

Expected output: `✔ Generated Prisma Client` + migration applied без ошибок.

**Step 3: Regenerate client для libs/prisma**

```bash
cd /path/to/cryptowallet
npm run db:generate
```

---

## Task 2: TelegramBotService

**Files:**
- Create: `apps/api/src/p2c/telegram-bot.service.ts`

```typescript
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

const TG_BASE = `https://api.telegram.org/bot`;

@Injectable()
export class TelegramBotService implements OnModuleInit {
  private readonly logger = new Logger(TelegramBotService.name);
  private readonly token = process.env.TELEGRAM_BOT_TOKEN || '';

  async onModuleInit() {
    if (!this.token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN not set — Telegram bot disabled');
      return;
    }
    const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL;
    if (webhookUrl) {
      await this.setWebhook(webhookUrl);
    }
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    if (!this.token) return;
    try {
      const res = await fetch(`${TG_BASE}${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
      });
      if (!res.ok) {
        this.logger.error(`[TG] sendMessage failed ${chatId}: ${await res.text()}`);
      }
    } catch (err: any) {
      this.logger.error(`[TG] sendMessage error: ${err.message}`);
    }
  }

  async setWebhook(url: string): Promise<void> {
    if (!this.token) return;
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
    try {
      const res = await fetch(`${TG_BASE}${this.token}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          secret_token: secret || undefined,
          allowed_updates: ['message'],
        }),
      });
      const data = await res.json();
      this.logger.log(`[TG] Webhook set → ${url}: ${JSON.stringify(data)}`);
    } catch (err: any) {
      this.logger.error(`[TG] setWebhook error: ${err.message}`);
    }
  }
}
```

---

## Task 3: CounterpartyMatchService

**Files:**
- Create: `apps/api/src/p2c/counterparty-match.service.ts`

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { Counterparty } from '@prisma/client';

@Injectable()
export class CounterpartyMatchService {
  private readonly logger = new Logger(CounterpartyMatchService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Найти активного контрагента с достаточным дневным лимитом.
   * Сбрасывает usedTodayRub если прошло >24ч.
   */
  async findAvailable(fiatAmount: number): Promise<Counterparty | null> {
    // Сброс дневного лимита у "протухших" записей
    await this.prisma.counterparty.updateMany({
      where: {
        isActive: true,
        dailyResetAt: { lt: new Date(Date.now() - 86_400_000) },
      },
      data: { usedTodayRub: 0, dailyResetAt: new Date() },
    });

    // Prisma не поддерживает фильтр по разности Decimal-полей →
    // используем $queryRaw для "dailyLimitRub - usedTodayRub >= fiatAmount"
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Counterparty"
      WHERE "isActive" = true
        AND ("dailyLimitRub" - "usedTodayRub") >= ${fiatAmount}::numeric
      ORDER BY "usedTodayRub" ASC
      LIMIT 1
    `;

    if (rows.length === 0) return null;
    return this.prisma.counterparty.findUnique({ where: { id: rows[0].id } });
  }

  /**
   * Зафиксировать использование дневного лимита.
   */
  async consumeLimit(counterpartyId: string, fiatAmount: number): Promise<void> {
    await this.prisma.counterparty.update({
      where: { id: counterpartyId },
      data: { usedTodayRub: { increment: fiatAmount } },
    });
    this.logger.log(`[Match] Counterparty ${counterpartyId} consumed ${fiatAmount} RUB`);
  }

  /**
   * Зачислить USDT контрагенту (после подтверждения платежа).
   */
  async creditUsdt(counterpartyId: string, amountUsdt: number): Promise<void> {
    await this.prisma.counterparty.update({
      where: { id: counterpartyId },
      data: { balanceUsdt: { increment: amountUsdt } },
    });
    this.logger.log(`[Match] Counterparty ${counterpartyId} credited ${amountUsdt} USDT`);
  }
}
```

---

## Task 4: TelegramBotController (webhook handler)

**Files:**
- Create: `apps/api/src/p2c/telegram-bot.controller.ts`

```typescript
/**
 * P2C Settlement — Telegram Bot Webhook
 *
 * Flow:
 * Counterparty clicks /confirm_{orderId}
 *   → settle USDT for user (LedgerService)
 *   → credit USDT to counterparty
 *   → Transaction → COMPLETED
 *   → notify user via Telegram
 *
 * Counterparty clicks /decline_{orderId}
 *   → re-enqueue for next counterparty (up to MAX_ATTEMPTS)
 *   → or release hold and fail order
 */

import {
  Controller, Post, Req, Res, Headers, Logger
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from '../wallet/ledger.service';
import { CounterpartyMatchService } from './counterparty-match.service';
import { TelegramBotService } from './telegram-bot.service';

const MAX_MATCH_ATTEMPTS = Number(process.env.MAX_COUNTERPARTY_MATCH_ATTEMPTS || 3);
const PAYMENT_EXPIRY_SEC = Number(process.env.PAYMENT_EXPIRY_SECONDS || 300);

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
  @ApiOperation({ summary: 'Telegram Bot webhook for counterparty commands' })
  async handleUpdate(
    @Req() req: Request,
    @Res() res: Response,
    @Headers('x-telegram-bot-api-secret-token') secret: string,
  ) {
    // Verify Telegram secret token
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
    if (expectedSecret && secret !== expectedSecret) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Telegram always expects 200 quickly — respond first, process async
    res.status(200).json({ ok: true });

    const update = req.body;
    const text: string = update?.message?.text?.trim() || '';
    const fromId = String(update?.message?.from?.id || '');
    const chatId = String(update?.message?.chat?.id || fromId);

    this.logger.log(`[Bot] Update from ${fromId}: ${text}`);

    try {
      if (text.startsWith('/confirm_')) {
        const orderId = text.slice(9).trim();
        await this.handleConfirm(orderId, fromId, chatId);
      } else if (text.startsWith('/decline_')) {
        const orderId = text.slice(9).trim();
        await this.handleDecline(orderId, fromId, chatId);
      }
    } catch (err: any) {
      this.logger.error(`[Bot] Error processing update: ${err.message}`);
    }
  }

  // ─── CONFIRM ─────────────────────────────────────────────────────────────

  private async handleConfirm(orderId: string, fromTelegramId: string, chatId: string) {
    this.logger.log(`[Bot] /confirm_${orderId} from ${fromTelegramId}`);

    const order = await this.prisma.paymentOrder.findUnique({
      where: { id: orderId },
    });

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

    // Verify this counterparty owns the task
    const task = await this.prisma.counterpartyTask.findFirst({
      where: { orderId, status: 'SENT' },
      include: { counterparty: true },
    });

    if (!task || task.counterparty.telegramId !== fromTelegramId) {
      await this.bot.sendMessage(chatId, '❌ У вас нет прав на этот заказ.');
      return;
    }

    const tx = await this.prisma.transaction.findUnique({
      where: { id: order.transactionId },
    });
    if (!tx) {
      await this.bot.sendMessage(chatId, '❌ Транзакция не найдена.');
      return;
    }

    // Get walletId from hold entry
    const holdEntry = await this.prisma.ledgerEntry.findFirst({
      where: { reference: `hold:${tx.id}` },
    });

    if (!holdEntry) {
      this.logger.error(`[Bot] No hold entry for tx ${tx.id}`);
      await this.bot.sendMessage(chatId, '❌ Ошибка: hold не найден.');
      return;
    }

    // Atomic: settle ledger + update order + credit counterparty
    await this.prisma.$transaction(async (prismaTx) => {
      // 1. Create SETTLE audit entry (balance already deducted by HOLD)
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
          amount: 0,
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

      // 2. Complete the task
      await prismaTx.counterpartyTask.update({
        where: { id: task.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });

      // 3. Update order
      await prismaTx.paymentOrder.update({
        where: { id: orderId },
        data: { status: 'CONFIRMED' },
      });

      // 4. Update transaction
      await prismaTx.transaction.update({
        where: { id: tx.id },
        data: { status: 'COMPLETED' },
      });
    });

    // 5. Credit USDT to counterparty (outside atomic tx for simplicity)
    await this.match.creditUsdt(task.counterpartyId, Number(tx.amount));

    this.logger.log(`[Bot] ✅ Order ${orderId} CONFIRMED. USDT credited to counterparty ${task.counterpartyId}`);

    // 6. Notify counterparty
    await this.bot.sendMessage(
      chatId,
      `✅ Подтверждено!\n💰 Зачислено: <b>${Number(tx.amount).toFixed(4)} USDT</b>`,
    );

    // 7. Notify user
    const user = await this.prisma.user.findUnique({ where: { id: tx.userId } });
    if (user?.telegramId) {
      await this.bot.sendMessage(
        user.telegramId,
        `✅ Платёж выполнен!\n💵 ${Number(tx.fiatAmount)} ₽ → <b>${Number(tx.amount).toFixed(4)} USDT</b>\nСпасибо за использование RightWallet 🚀`,
      );
    }
  }

  // ─── DECLINE ─────────────────────────────────────────────────────────────

  private async handleDecline(orderId: string, fromTelegramId: string, chatId: string) {
    this.logger.log(`[Bot] /decline_${orderId} from ${fromTelegramId}`);

    const order = await this.prisma.paymentOrder.findUnique({
      where: { id: orderId },
    });

    if (!order || !['PENDING', 'MATCHED'].includes(order.status)) {
      await this.bot.sendMessage(chatId, '❌ Заказ не найден или уже завершён.');
      return;
    }

    // Verify ownership
    const task = await this.prisma.counterpartyTask.findFirst({
      where: { orderId, status: 'SENT' },
      include: { counterparty: true },
    });

    if (!task || task.counterparty.telegramId !== fromTelegramId) {
      await this.bot.sendMessage(chatId, '❌ У вас нет прав на этот заказ.');
      return;
    }

    // Mark task as failed
    await this.prisma.counterpartyTask.update({
      where: { id: task.id },
      data: { status: 'FAILED', completedAt: new Date() },
    });

    // Release counterparty limit
    const tx = await this.prisma.transaction.findUnique({ where: { id: order.transactionId } });
    if (tx?.fiatAmount) {
      await this.prisma.counterparty.update({
        where: { id: task.counterpartyId },
        data: { usedTodayRub: { decrement: Number(tx.fiatAmount) } },
      });
    }

    const newAttempts = order.matchAttempts + 1;

    if (newAttempts >= MAX_MATCH_ATTEMPTS) {
      // Max attempts reached — fail the order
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

      // Release hold
      await this.releaseHold(order.transactionId);

      const user = tx && (await this.prisma.user.findUnique({ where: { id: tx.userId } }));
      if (user?.telegramId) {
        await this.bot.sendMessage(
          user.telegramId,
          '❌ К сожалению, не удалось найти контрагента. Средства возвращены.',
        );
      }

      this.logger.log(`[Bot] Order ${orderId} FAILED after ${newAttempts} attempts`);
    } else {
      // Re-enqueue for next counterparty
      await this.prisma.paymentOrder.update({
        where: { id: orderId },
        data: { status: 'PENDING', matchAttempts: newAttempts, counterpartyId: null },
      });

      await this.redis.lpush('payment.created', order.transactionId);
      this.logger.log(`[Bot] Order ${orderId} declined, re-enqueued (attempt ${newAttempts}/${MAX_MATCH_ATTEMPTS})`);
    }

    await this.bot.sendMessage(chatId, '↩️ Заказ отклонён.');
  }

  // ─── HELPERS ─────────────────────────────────────────────────────────────

  private async releaseHold(transactionId: string) {
    const holdEntry = await this.prisma.ledgerEntry.findFirst({
      where: { reference: `hold:${transactionId}` },
    });
    if (!holdEntry) return;

    const tx = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!tx) return;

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
```

---

## Task 5: P2C Module

**Files:**
- Create: `apps/api/src/p2c/p2c.module.ts`

```typescript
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
```

---

## Task 6: Register P2cModule in AppModule

**Files:**
- Modify: `apps/api/src/app.module.ts`

```typescript
import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { WalletModule } from './wallet/wallet.module';
import { PaymentModule } from './payment/payment.module';
import { KycModule } from './kyc/kyc.module';
import { WithdrawalModule } from './withdrawal/withdrawal.module';
import { ReferralModule } from './referral/referral.module';
import { VaultModule } from './vault/vault.module';
import { SettlementModule } from './settlement/settlement.module';
import { AdminModule } from './admin/admin.module';
import { HealthModule } from './health/health.module';
import { P2cModule } from './p2c/p2c.module';

@Module({
  imports: [
    VaultModule, AuthModule, WalletModule, PaymentModule,
    KycModule, WithdrawalModule, ReferralModule,
    SettlementModule, AdminModule, HealthModule,
    P2cModule,   // ← добавить
  ],
})
export class AppModule {}
```

---

## Task 7: Redirect payment queue → `payment.created`

**Files:**
- Modify: `apps/api/src/payment/payment.service.ts`

Найти строку ~247 в `confirmPayment()`:
```typescript
// Push to settlement queue
await this.redis.lpush('queue:settlement', paymentId);
```

Заменить на:
```typescript
// Push to P2C settlement queue
await this.redis.lpush('payment.created', paymentId);
```

---

## Task 8: P2C Worker

**Files:**
- Create: `apps/worker/src/p2c-worker.ts`

```typescript
/**
 * P2C Worker — Counterparty Matching
 *
 * Flow:
 * 1. BRPOP payment.created
 * 2. Найти или создать PaymentOrder для этой транзакции
 * 3. Найти активного контрагента с достаточным лимитом
 * 4. Создать CounterpartyTask, обновить лимит
 * 5. Отправить Telegram сообщение контрагенту
 * 6. Установить timeout: если нет ответа за 60с → пробовать следующего
 *
 * Failure modes:
 * - Нет контрагента: retry через 30s (до MAX_ATTEMPTS)
 * - Telegram API недоступен: log + retry task через 5s
 * - DB недоступна: crash, systemd перезапустит
 */

import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

const COUNTERPARTY_TIMEOUT_MS = Number(process.env.COUNTERPARTY_TIMEOUT_MS || 60_000);
const MAX_MATCH_ATTEMPTS = Number(process.env.MAX_COUNTERPARTY_MATCH_ATTEMPTS || 3);
const PAYMENT_EXPIRY_SEC = Number(process.env.PAYMENT_EXPIRY_SECONDS || 300);
const SETTLEMENT_COMMISSION = Number(process.env.SETTLEMENT_COMMISSION_PERCENT || 2);
const TG_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TG_BASE = `https://api.telegram.org/bot${TG_BOT_TOKEN}`;

// ─── LOGGING ────────────────────────────────────────────────────────────────

const log = (msg: string) => console.log(`[P2C][${new Date().toISOString()}] ${msg}`);
const err = (msg: string, e?: any) => console.error(`[P2C][${new Date().toISOString()}] ${msg}`, e || '');

// ─── TELEGRAM ────────────────────────────────────────────────────────────────

async function sendTelegram(chatId: string, text: string): Promise<boolean> {
  if (!TG_BOT_TOKEN) {
    log(`[TG] No token — skipping message to ${chatId}`);
    return false;
  }
  try {
    const res = await fetch(`${TG_BASE}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    });
    if (!res.ok) {
      err(`[TG] sendMessage failed (${res.status}): ${await res.text()}`);
      return false;
    }
    return true;
  } catch (e: any) {
    err(`[TG] sendMessage error: ${e.message}`);
    return false;
  }
}

// ─── COUNTERPARTY MATCHING ───────────────────────────────────────────────────

async function findAvailableCounterparty(fiatAmount: number) {
  // Сброс дневного лимита если >24ч
  await prisma.counterparty.updateMany({
    where: {
      isActive: true,
      dailyResetAt: { lt: new Date(Date.now() - 86_400_000) },
    },
    data: { usedTodayRub: 0, dailyResetAt: new Date() },
  });

  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Counterparty"
    WHERE "isActive" = true
      AND ("dailyLimitRub" - "usedTodayRub") >= ${fiatAmount}::numeric
    ORDER BY "usedTodayRub" ASC
    LIMIT 1
  `;

  if (rows.length === 0) return null;
  return prisma.counterparty.findUnique({ where: { id: rows[0].id } });
}

// ─── MAIN PROCESSOR ─────────────────────────────────────────────────────────

async function processPayment(paymentId: string) {
  log(`Processing payment: ${paymentId}`);

  const tx = await prisma.transaction.findUnique({ where: { id: paymentId } });
  if (!tx) { err(`Transaction ${paymentId} not found`); return; }

  if (!['DEBIT_RESERVED'].includes(tx.status)) {
    log(`Transaction ${paymentId} in unexpected state: ${tx.status}, skipping`);
    return;
  }

  // Find or create PaymentOrder
  let order = await prisma.paymentOrder.findUnique({ where: { transactionId: paymentId } });

  if (!order) {
    const sbpRecipient = tx.recipient || (tx.qrData as any)?.recipient || 'unknown';
    order = await prisma.paymentOrder.create({
      data: {
        transactionId: paymentId,
        sbpRecipient,
        matchAttempts: 0,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + PAYMENT_EXPIRY_SEC * 1000),
      },
    });
    log(`Created PaymentOrder ${order.id} for tx ${paymentId}`);
  }

  // Check expiry
  if (order.expiresAt < new Date()) {
    log(`Order ${order.id} EXPIRED`);
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'EXPIRED' } });
    await prisma.transaction.update({ where: { id: paymentId }, data: { status: 'CANCELLED' } });
    await releaseHold(paymentId);
    return;
  }

  // Check attempts
  if (order.matchAttempts >= MAX_MATCH_ATTEMPTS) {
    log(`Order ${order.id} FAILED: max attempts`);
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'FAILED' } });
    await prisma.transaction.update({
      where: { id: paymentId },
      data: { status: 'CANCELLED', metadata: { failureReason: 'No counterparty (max attempts)' } },
    });
    await releaseHold(paymentId);
    return;
  }

  const fiatAmount = Number(tx.fiatAmount || 0);
  const counterparty = await findAvailableCounterparty(fiatAmount);

  if (!counterparty) {
    log(`No counterparty available for ${fiatAmount} RUB — will retry in 30s`);
    // Re-enqueue with delay
    setTimeout(() => redis.lpush('payment.created', paymentId).catch(() => {}), 30_000);
    return;
  }

  // Consume counterparty limit
  await prisma.counterparty.update({
    where: { id: counterparty.id },
    data: { usedTodayRub: { increment: fiatAmount } },
  });

  // Create task
  const task = await prisma.counterpartyTask.create({
    data: {
      orderId: order.id,
      counterpartyId: counterparty.id,
      status: 'SENT',
      sentAt: new Date(),
    },
  });

  // Update order
  await prisma.paymentOrder.update({
    where: { id: order.id },
    data: {
      counterpartyId: counterparty.id,
      status: 'MATCHED',
      matchAttempts: { increment: 1 },
    },
  });

  log(`Matched order ${order.id} → counterparty ${counterparty.id} (task ${task.id})`);

  // Send Telegram message to counterparty
  const commission = (fiatAmount * SETTLEMENT_COMMISSION) / 100;
  const netFiat = fiatAmount - commission;
  const cryptoAmount = Number(tx.amount);
  const sbpRecipient = order.sbpRecipient;

  const message =
    `🔔 <b>Новый платёж</b>\n\n` +
    `💵 Сумма перевода: <b>${netFiat.toLocaleString('ru-RU')} ₽</b>\n` +
    `👤 Получатель (СБП): <b>${sbpRecipient}</b>\n` +
    `💰 Получишь: <b>${cryptoAmount.toFixed(4)} USDT</b>\n\n` +
    `Подтверди перевод:\n` +
    `✅ /confirm_${order.id}\n` +
    `❌ /decline_${order.id}`;

  const sent = await sendTelegram(counterparty.telegramId, message);

  if (!sent) {
    err(`Failed to send Telegram to counterparty ${counterparty.id} — will retry task`);
    // Restore limit and re-enqueue
    await prisma.counterparty.update({
      where: { id: counterparty.id },
      data: { usedTodayRub: { decrement: fiatAmount } },
    });
    await prisma.counterpartyTask.update({ where: { id: task.id }, data: { status: 'FAILED' } });
    await prisma.paymentOrder.update({
      where: { id: order.id },
      data: { status: 'PENDING', counterpartyId: null },
    });
    setTimeout(() => redis.lpush('payment.created', paymentId).catch(() => {}), 5_000);
    return;
  }

  log(`✅ Telegram sent to counterparty ${counterparty.id} for order ${order.id}`);
}

// ─── RELEASE HOLD ────────────────────────────────────────────────────────────

async function releaseHold(transactionId: string) {
  try {
    const holdEntry = await prisma.ledgerEntry.findFirst({
      where: { reference: `hold:${transactionId}` },
    });
    if (!holdEntry) return;

    const lastEntry = await prisma.ledgerEntry.findFirst({
      where: { userId: holdEntry.userId, walletId: holdEntry.walletId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { balance: true },
    });

    await prisma.ledgerEntry.create({
      data: {
        userId: holdEntry.userId,
        walletId: holdEntry.walletId,
        type: 'CREDIT',
        amount: Number(holdEntry.amount),
        balance: Number(lastEntry?.balance || 0) + Number(holdEntry.amount),
        reference: `p2c:release:${transactionId}`,
        metadata: { subtype: 'RELEASE', reason: 'P2C failed/expired', transactionId },
      },
    });

    log(`Hold released for tx ${transactionId}`);
  } catch (e: any) {
    err(`Failed to release hold for ${transactionId}: ${e.message}`);
  }
}

// ─── TIMEOUT CHECKER ─────────────────────────────────────────────────────────

async function checkTimeouts() {
  const cutoff = new Date(Date.now() - COUNTERPARTY_TIMEOUT_MS);

  const staleTasks = await prisma.counterpartyTask.findMany({
    where: {
      status: 'SENT',
      sentAt: { lt: cutoff },
    },
    include: { order: true },
  });

  for (const task of staleTasks) {
    const order = task.order;
    log(`Timeout: task ${task.id} for order ${order.id} — trying next counterparty`);

    // Restore limit
    const tx = await prisma.transaction.findUnique({ where: { id: order.transactionId } });
    if (tx?.fiatAmount) {
      await prisma.counterparty.update({
        where: { id: task.counterpartyId },
        data: { usedTodayRub: { decrement: Number(tx.fiatAmount) } },
      }).catch(() => {});
    }

    await prisma.counterpartyTask.update({ where: { id: task.id }, data: { status: 'FAILED' } });

    if (order.status !== 'CONFIRMED' && order.status !== 'FAILED' && order.status !== 'EXPIRED') {
      await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'PENDING', counterpartyId: null },
      });
      // Re-enqueue
      await redis.lpush('payment.created', order.transactionId).catch(() => {});
    }
  }

  if (staleTasks.length > 0) {
    log(`Handled ${staleTasks.length} timed-out tasks`);
  }
}

// ─── MAIN ────────────────────────────────────────────────────────────────────

async function main() {
  log('💳 P2C Worker started');
  log(`Config: timeout=${COUNTERPARTY_TIMEOUT_MS}ms, maxAttempts=${MAX_MATCH_ATTEMPTS}, commission=${SETTLEMENT_COMMISSION}%`);

  // Timeout checker every 10s
  setInterval(checkTimeouts, 10_000);

  // Main queue loop
  while (true) {
    try {
      const item = await redis.brpop('payment.created', 5);
      if (item) {
        const [, paymentId] = item;
        await processPayment(paymentId);
      }
    } catch (e: any) {
      err(`Queue error: ${e.message}`);
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }
}

main().catch((e) => {
  console.error('P2C Worker fatal:', e);
  process.exit(1);
});
```

---

## Task 9: Добавить переменные окружения

**Files:**
- Create: `.env.example` (в корне репо)

```bash
# ── Database ────────────────────────────────
DATABASE_URL=postgresql://user:pass@host:5432/cryptowallet

# ── Redis ───────────────────────────────────
REDIS_URL=redis://:password@localhost:6379

# ── Auth ────────────────────────────────────
JWT_SECRET=changeme
JWT_EXPIRES_IN=7d

# ── Telegram (User Mini App) ─────────────────
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_URL=https://your-railway-app.railway.app/webhook/tg-bot
TELEGRAM_WEBHOOK_SECRET=your-random-secret-here

# ── P2C Settlement ───────────────────────────
SETTLEMENT_COMMISSION_PERCENT=2
PAYMENT_EXPIRY_SECONDS=300
MAX_COUNTERPARTY_MATCH_ATTEMPTS=3
COUNTERPARTY_TIMEOUT_MS=60000

# ── Payout Provider ──────────────────────────
PAYOUT_PROVIDER=stub
# PAYOUT_PROVIDER=tinkoff
# TINKOFF_API_KEY=
# TINKOFF_SECRET_KEY=
# PAYOUT_WEBHOOK_SECRET=

# ── KYC (Sumsub) ────────────────────────────
# SUMSUB_APP_TOKEN=
# SUMSUB_SECRET_KEY=
# SUMSUB_WEBHOOK_SECRET=
```

---

## Task 10: Проверка flow после деплоя

**Railway env vars — добавить:**
```
TELEGRAM_BOT_TOKEN       = <ваш bot token>
TELEGRAM_WEBHOOK_URL     = https://<your-api>.railway.app/webhook/tg-bot
TELEGRAM_WEBHOOK_SECRET  = <random 32-char string>
SETTLEMENT_COMMISSION_PERCENT = 2
PAYMENT_EXPIRY_SECONDS   = 300
MAX_COUNTERPARTY_MATCH_ATTEMPTS = 3
COUNTERPARTY_TIMEOUT_MS  = 60000
```

**Зарегистрировать контрагента (через Prisma Studio или SQL):**
```sql
INSERT INTO "Counterparty" (id, "telegramId", name, "isActive", "dailyLimitRub", "usedTodayRub", "balanceUsdt", "dailyResetAt", "createdAt", "updatedAt")
VALUES (gen_random_uuid(), '123456789', 'Test Counterparty', true, 50000, 0, 0, now(), now(), now());
```

**Smoke test flow:**
1. Запустить API + P2C Worker
2. POST /payment/preview с QR
3. POST /payment/confirm с PIN
4. Проверить Redis: `LLEN payment.created` → должен быть 0 (worker взял)
5. В Telegram боте должно прийти сообщение контрагенту
6. Отправить `/confirm_{orderId}` → пользователь получит уведомление
7. Проверить Transaction.status = COMPLETED в БД

---

## Task 11: P2C Flow комментарий (в settlement-worker.ts)

Добавить в начало `apps/worker/src/settlement-worker.ts` после существующего комментария:

```typescript
/**
 * NOTE: P2C payments (PAYMENT_QR type) are now handled by p2c-worker.ts
 * which reads from 'payment.created' queue.
 * This worker handles bank outbound payouts (future: WITHDRAWAL_SBP, WITHDRAWAL_CARD).
 */
```

---

## Summary: что было создано/изменено

| Action | File | What |
|--------|------|------|
| Modify | `apps/api/prisma/schema.prisma` | +3 models, +2 enums |
| Modify | `libs/prisma/schema.prisma` | same |
| Create | `apps/api/src/p2c/telegram-bot.service.ts` | TG API wrapper |
| Create | `apps/api/src/p2c/counterparty-match.service.ts` | Counterparty matching |
| Create | `apps/api/src/p2c/telegram-bot.controller.ts` | `/confirm_*` `/decline_*` |
| Create | `apps/api/src/p2c/p2c.module.ts` | NestJS module |
| Modify | `apps/api/src/app.module.ts` | +P2cModule |
| Modify | `apps/api/src/payment/payment.service.ts` | queue: `payment.created` |
| Create | `apps/worker/src/p2c-worker.ts` | P2C matching worker |
| Create | `.env.example` | env vars |
| Modify | `apps/worker/src/settlement-worker.ts` | +comment |
