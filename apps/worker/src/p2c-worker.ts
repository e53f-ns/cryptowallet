/**
 * P2C Worker — Counterparty Matching
 *
 * Flow:
 * 1. BRPOP payment.created
 * 2. Найти или создать PaymentOrder для этой транзакции
 * 3. Найти активного контрагента с достаточным лимитом
 * 4. Создать CounterpartyTask, обновить лимит
 * 5. Отправить Telegram сообщение контрагенту
 * 6. Timeout checker: если нет ответа за COUNTERPARTY_TIMEOUT_MS → пробовать следующего
 *
 * Failure modes:
 * - Нет контрагента: retry через 30s (до MAX_ATTEMPTS раз)
 * - Telegram API недоступен: log + retry task через 5s
 * - DB недоступна: crash, systemd перезапустит
 * - order.expiresAt прошёл: EXPIRED + release hold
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

// Escape HTML special chars to prevent injection in Telegram HTML messages
function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ─── LOGGING ─────────────────────────────────────────────────────────────────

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

async function findAndLockCounterparty(fiatAmount: number) {
  // Сброс дневного лимита если >24ч
  await prisma.counterparty.updateMany({
    where: {
      isActive: true,
      dailyResetAt: { lt: new Date(Date.now() - 86_400_000) },
    },
    data: { usedTodayRub: 0, dailyResetAt: new Date() },
  });

  // Atomic SELECT + UPDATE to prevent TOCTOU race condition
  const rows = await prisma.$queryRaw<Array<{ id: string; "telegramId": string; "balanceUsdt": number }>>`
    UPDATE "Counterparty"
    SET "usedTodayRub" = "usedTodayRub" + ${fiatAmount}::numeric
    WHERE id = (
      SELECT id FROM "Counterparty"
      WHERE "isActive" = true
        AND ("dailyLimitRub" - "usedTodayRub") >= ${fiatAmount}::numeric
      ORDER BY "usedTodayRub" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "telegramId", "balanceUsdt"
  `;

  if (rows.length === 0) return null;
  return prisma.counterparty.findUnique({ where: { id: rows[0].id } });
}

// ─── RELEASE HOLD ─────────────────────────────────────────────────────────────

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

// ─── MAIN PROCESSOR ──────────────────────────────────────────────────────────

async function processPayment(paymentId: string) {
  log(`Processing payment: ${paymentId}`);

  const tx = await prisma.transaction.findUnique({ where: { id: paymentId } });
  if (!tx) { err(`Transaction ${paymentId} not found`); return; }

  if (tx.status !== 'DEBIT_RESERVED') {
    log(`Transaction ${paymentId} in unexpected state: ${tx.status} — skipping`);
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
    log(`Order ${order.id} FAILED: max attempts (${order.matchAttempts})`);
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'FAILED' } });
    await prisma.transaction.update({
      where: { id: paymentId },
      data: { status: 'CANCELLED', metadata: { failureReason: 'No counterparty (max attempts)' } },
    });
    await releaseHold(paymentId);
    return;
  }

  const fiatAmount = Number(tx.fiatAmount || 0);
  const counterparty = await findAndLockCounterparty(fiatAmount);

  if (!counterparty) {
    log(`No counterparty available for ${fiatAmount} RUB — retrying in 30s`);
    setTimeout(() => redis.lpush('payment.created', paymentId).catch(() => {}), 30_000);
    return;
  }

  // Create task
  const task = await prisma.counterpartyTask.create({
    data: {
      orderId: order.id,
      counterpartyId: counterparty.id,
      status: 'SENT',
      sentAt: new Date(),
    },
  });

  // Update order (matchAttempts incremented only after successful TG send below)
  await prisma.paymentOrder.update({
    where: { id: order.id },
    data: {
      counterpartyId: counterparty.id,
      status: 'MATCHED',
    },
  });

  log(`Matched order ${order.id} → counterparty ${counterparty.id} (task ${task.id})`);

  // Build Telegram message
  const commission = (fiatAmount * SETTLEMENT_COMMISSION) / 100;
  const netFiat = fiatAmount - commission;
  const cryptoAmount = Number(tx.amount);

  const message =
    `🔔 <b>Новый платёж</b>\n\n` +
    `💵 Переведи: <b>${netFiat.toLocaleString('ru-RU')} ₽</b>\n` +
    `👤 Получатель (СБП): <b>${escHtml(order.sbpRecipient)}</b>\n` +
    `💰 Получишь: <b>${cryptoAmount.toFixed(4)} USDT</b>\n\n` +
    `✅ /confirm_${order.id}\n` +
    `❌ /decline_${order.id}`;

  const sent = await sendTelegram(counterparty.telegramId, message);

  if (!sent) {
    err(`Failed to send Telegram to counterparty ${counterparty.id} — retrying in 5s`);
    // Restore limit and reset order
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
  await prisma.paymentOrder.update({
    where: { id: order.id },
    data: { matchAttempts: { increment: 1 } },
  });
}

// ─── TIMEOUT CHECKER ─────────────────────────────────────────────────────────

async function checkTimeouts() {
  const cutoff = new Date(Date.now() - COUNTERPARTY_TIMEOUT_MS);

  const staleTasks = await prisma.counterpartyTask.findMany({
    where: { status: 'SENT', sentAt: { lt: cutoff } },
    include: { order: true },
  });

  for (const task of staleTasks) {
    const order = task.order;
    log(`Timeout: task ${task.id} for order ${order.id} — trying next counterparty`);

    const tx = await prisma.transaction.findUnique({ where: { id: order.transactionId } });
    if (tx?.fiatAmount) {
      await prisma.counterparty.update({
        where: { id: task.counterpartyId },
        data: { usedTodayRub: { decrement: Number(tx.fiatAmount) } },
      }).catch(() => {});
    }

    await prisma.counterpartyTask.update({ where: { id: task.id }, data: { status: 'FAILED' } });

    if (!['CONFIRMED', 'FAILED', 'EXPIRED'].includes(order.status)) {
      await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'PENDING', counterpartyId: null },
      });
      await redis.lpush('payment.created', order.transactionId).catch(() => {});
    }
  }

  if (staleTasks.length > 0) {
    log(`Handled ${staleTasks.length} timed-out tasks`);
  }
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function main() {
  log('💳 P2C Worker started');

  if (!process.env.REDIS_URL) {
    console.error('[P2C] REDIS_URL is not set — cannot connect to queue. Exiting.');
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error('[P2C] DATABASE_URL is not set — cannot connect to database. Exiting.');
    process.exit(1);
  }
  if (!TG_BOT_TOKEN) {
    log('WARNING: TELEGRAM_BOT_TOKEN is not set — Telegram notifications will be skipped');
  }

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
