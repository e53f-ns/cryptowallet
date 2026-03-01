/**
 * Settlement Worker
 *
 * Processes payment settlements:
 * 1. Dequeue from Redis queue
 * 2. Send fiat via bank partner
 * 3. Finalize or reverse in ledger
 *
 * Also handles:
 * - Hold expiry (auto-reverse after 60s)
 * - Reconciliation (FIAT_SENT but not SETTLED after 1h)
 * - Retry with exponential backoff
 */

import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://:cw_redis_2026@localhost:6379');

const HOLD_TTL_MS = 60_000;           // 60 seconds
const MAX_RETRIES = 3;
const RETRY_BACKOFF_BASE = 2000;       // 2s, 4s, 8s
const RECONCILE_THRESHOLD_MS = 3600_000; // 1 hour
const POLL_INTERVAL = 1000;            // 1 second

// ============ SETTLEMENT PROCESSOR ============

interface SettlementJob {
  paymentId: string;
  userId: string;
  walletId: string;
  fiatAmount: number;
  cryptoAmount: number;
  feeCrypto: number;
  recipient: string;
  rate: number;
  enqueuedAt: number;
  retryCount: number;
}

async function processSettlement(paymentId: string) {
  const jobStr = await redis.get(`settlement:${paymentId}`);
  if (!jobStr) {
    console.log(`[Settlement] No job found for ${paymentId}, skipping`);
    return;
  }

  const job: SettlementJob = JSON.parse(jobStr);

  try {
    // 1. Verify payment is still in DEBIT_RESERVED
    const payment = await prisma.transaction.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      console.log(`[Settlement] Payment ${paymentId} not found`);
      return;
    }

    if (payment.status === 'COMPLETED') {
      console.log(`[Settlement] Payment ${paymentId} already settled`);
      return;
    }

    if (payment.status !== 'DEBIT_RESERVED' && payment.status !== 'PROCESSING') {
      console.log(`[Settlement] Payment ${paymentId} in unexpected state: ${payment.status}`);
      return;
    }

    // 2. Update to PROCESSING
    await prisma.transaction.update({
      where: { id: paymentId },
      data: { status: 'PROCESSING' },
    });

    // 3. Send fiat via bank partner
    const fiatResult = await sendFiat({
      amount: job.fiatAmount,
      recipient: job.recipient,
      reference: paymentId,
    });

    if (fiatResult.success) {
      // 4a. SUCCESS: Update to FIAT_SENT → SETTLED
      await prisma.transaction.update({
        where: { id: paymentId },
        data: {
          status: 'COMPLETED', // SETTLED
          metadata: {
            ...(payment.metadata as any || {}),
            fiatTxId: fiatResult.txId,
            settledAt: Date.now(),
          },
        },
      });

      // 5. Finalize in ledger (audit entries)
      try {
        // Get last entry for balance
        const lastEntry = await prisma.ledgerEntry.findFirst({
          where: { userId: job.userId, walletId: job.walletId },
          orderBy: { createdAt: 'desc' },
          select: { balance: true },
        });
        const balance = lastEntry ? Number(lastEntry.balance) : 0;

        // Settle audit entry
        await prisma.ledgerEntry.create({
          data: {
            userId: job.userId,
            walletId: job.walletId,
            type: 'DEBIT',
            amount: 0,
            balance,
            reference: `settle:${paymentId}`,
            metadata: {
              subtype: 'SETTLE',
              fiatAmount: job.fiatAmount,
              cryptoAmount: job.cryptoAmount,
              fiatTxId: fiatResult.txId,
            },
          },
        }).catch(() => {}); // Idempotent — ignore duplicate

        // Fee audit entry
        if (job.feeCrypto > 0) {
          await prisma.ledgerEntry.create({
            data: {
              userId: job.userId,
              walletId: job.walletId,
              type: 'DEBIT',
              amount: 0,
              balance,
              reference: `fee:${paymentId}`,
              metadata: {
                subtype: 'FEE',
                feeAmount: job.feeCrypto,
              },
            },
          }).catch(() => {}); // Idempotent
        }
      } catch (err) {
        console.error(`[Settlement] Ledger finalize error for ${paymentId}:`, err);
        // Non-fatal: payment went through, ledger audit can be fixed
      }

      // 6. Release user lock
      await redis.del(`payment_lock:${job.userId}`);
      await redis.del(`settlement:${paymentId}`);

      console.log(`[Settlement] ✅ Payment ${paymentId} settled. Fiat: ${job.fiatAmount} RUB`);

    } else {
      // 4b. FAILURE: Retry or reverse
      if (job.retryCount < MAX_RETRIES) {
        // Retry with backoff
        job.retryCount++;
        await redis.set(`settlement:${paymentId}`, JSON.stringify(job), 'EX', 300);

        const backoff = RETRY_BACKOFF_BASE * Math.pow(2, job.retryCount - 1);
        console.log(
          `[Settlement] ⚠️ Payment ${paymentId} fiat failed (attempt ${job.retryCount}/${MAX_RETRIES}). Retrying in ${backoff}ms`,
        );

        setTimeout(() => {
          redis.lpush('queue:settlement', paymentId);
        }, backoff);

      } else {
        // Max retries exceeded — REVERSE
        await reversePayment(paymentId, job, `Fiat payment failed after ${MAX_RETRIES} retries: ${fiatResult.error}`);
      }
    }
  } catch (error: any) {
    console.error(`[Settlement] Fatal error processing ${paymentId}:`, error);

    if (job.retryCount < MAX_RETRIES) {
      job.retryCount++;
      await redis.set(`settlement:${paymentId}`, JSON.stringify(job), 'EX', 300);
      const backoff = RETRY_BACKOFF_BASE * Math.pow(2, job.retryCount - 1);
      setTimeout(() => redis.lpush('queue:settlement', paymentId), backoff);
    } else {
      await reversePayment(paymentId, job, `System error: ${error.message}`);
    }
  }
}

// ============ REVERSE (undo hold, restore balance) ============

async function reversePayment(paymentId: string, job: SettlementJob, reason: string) {
  try {
    // Update payment status
    await prisma.transaction.update({
      where: { id: paymentId },
      data: {
        status: 'CANCELLED', // REVERSED
        metadata: {
          failureReason: reason,
          reversedAt: Date.now(),
        },
      },
    });

    // Release hold in ledger (restore balance)
    const lastEntry = await prisma.ledgerEntry.findFirst({
      where: { userId: job.userId, walletId: job.walletId },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;
    const newBalance = currentBalance + job.cryptoAmount;

    await prisma.ledgerEntry.create({
      data: {
        userId: job.userId,
        walletId: job.walletId,
        type: 'CREDIT',
        amount: job.cryptoAmount,
        balance: newBalance,
        reference: `release:${paymentId}`,
        metadata: {
          subtype: 'RELEASE',
          reason,
          paymentId,
        },
      },
    }).catch(() => {}); // Idempotent

    // Release locks
    await redis.del(`payment_lock:${job.userId}`);
    await redis.del(`settlement:${paymentId}`);

    // Release limits
    await redis.incrbyfloat(
      `daily_used:${job.userId}:${new Date().toISOString().slice(0, 10)}`,
      -job.fiatAmount,
    );
    await redis.incrbyfloat(
      `monthly_used:${job.userId}:${new Date().toISOString().slice(0, 7)}`,
      -job.fiatAmount,
    );

    console.log(`[Settlement] 🔄 Payment ${paymentId} REVERSED. Reason: ${reason}`);
  } catch (err) {
    console.error(`[Settlement] CRITICAL: Failed to reverse payment ${paymentId}:`, err);
    // This needs manual intervention — alert admin
  }
}

// ============ FIAT GATEWAY (mock for MVP) ============

interface FiatResult {
  success: boolean;
  txId?: string;
  error?: string;
}

async function sendFiat(params: {
  amount: number;
  recipient: string;
  reference: string;
}): Promise<FiatResult> {
  // TODO: Replace with real bank partner API
  // For MVP: simulate with 95% success rate

  const isSuccess = Math.random() > 0.05; // 95% success for testing

  if (process.env.NODE_ENV === 'production') {
    // REAL IMPLEMENTATION:
    // const response = await bankPartnerApi.sendPayment({
    //   amount: params.amount,
    //   currency: 'RUB',
    //   recipient: params.recipient,
    //   reference: params.reference,
    // });
    // return { success: response.status === 'ok', txId: response.txId, error: response.error };
  }

  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 500 + Math.random() * 1500));

  if (isSuccess) {
    return {
      success: true,
      txId: `FIAT_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    };
  } else {
    return {
      success: false,
      error: 'Bank partner temporary unavailable',
    };
  }
}

// ============ HOLD EXPIRY CHECKER ============

async function checkExpiredHolds() {
  const cutoff = new Date(Date.now() - HOLD_TTL_MS);

  // Find payments stuck in DEBIT_RESERVED past TTL
  const expired = await prisma.transaction.findMany({
    where: {
      type: 'PAYMENT_QR',
      status: { in: ['DEBIT_RESERVED'] },
      updatedAt: { lt: cutoff },
    },
  });

  for (const payment of expired) {
    console.log(`[Expiry] Payment ${payment.id} hold expired. Reversing...`);

    const jobStr = await redis.get(`settlement:${payment.id}`);
    if (jobStr) {
      const job: SettlementJob = JSON.parse(jobStr);
      await reversePayment(payment.id, job, 'Hold expired (TTL)');
    } else {
      // No job data — manual reverse
      await prisma.transaction.update({
        where: { id: payment.id },
        data: { status: 'CANCELLED', metadata: { failureReason: 'Hold expired, no settlement job' } },
      });
    }
  }

  if (expired.length > 0) {
    console.log(`[Expiry] Reversed ${expired.length} expired holds`);
  }
}

// ============ RECONCILIATION ============

async function reconcile() {
  const threshold = new Date(Date.now() - RECONCILE_THRESHOLD_MS);

  // Find payments stuck in PROCESSING for too long
  const stuck = await prisma.transaction.findMany({
    where: {
      type: 'PAYMENT_QR',
      status: 'PROCESSING',
      updatedAt: { lt: threshold },
    },
  });

  if (stuck.length > 0) {
    console.log(`[Reconcile] ⚠️ Found ${stuck.length} stuck payments (PROCESSING > 1h):`);
    stuck.forEach((p) => {
      console.log(`  - ${p.id} | User: ${p.userId} | Amount: ${p.fiatAmount} RUB | Since: ${p.updatedAt}`);
    });
    // TODO: Send alert to admin (Telegram bot, email, etc.)
  }
}

// ============ MAIN LOOP ============

async function processQueue() {
  // BRPOP: blocking pop from settlement queue
  const item = await redis.brpop('queue:settlement', 5); // 5 sec timeout
  if (item) {
    const [, paymentId] = item;
    await processSettlement(paymentId);
  }
}

async function main() {
  console.log('💳 Settlement Worker started');

  // Main processing loop
  const loop = async () => {
    while (true) {
      try {
        await processQueue();
      } catch (err) {
        console.error('[Settlement] Queue processing error:', err);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  };

  // Hold expiry checker (every 10s)
  setInterval(checkExpiredHolds, 10_000);

  // Reconciliation (every 5 min)
  setInterval(reconcile, 5 * 60_000);

  // Start
  loop();
}

main().catch((err) => {
  console.error('Fatal error in settlement worker:', err);
  process.exit(1);
});
