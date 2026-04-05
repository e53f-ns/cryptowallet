/**
 * Settlement Worker — Production Grade
 *
 * Responsibilities:
 * 1. Process payment queue (Redis BRPOP)
 * 2. Send fiat via bank partner (stub until Track A)
 * 3. Handle failures: retry with backoff, auto-reverse
 * 4. Hold expiry: auto-reverse DEBIT_RESERVED > TTL
 * 5. Reconcile: detect stuck FIAT_SENT without confirmation
 * 6. Resume: on restart, recover in-flight operations
 *
 * Failure Modes:
 * - Worker crash mid-HOLD → resume: no ledger change yet, safe
 * - Worker crash after HOLD before fiat → resume: retry fiat or reverse
 * - Worker crash after fiat before confirm → reconcile job catches it
 * - Redis down → reject new operations (fail-safe)
 * - DB down → crash, systemd restarts, retry on reconnect
 *
 * NOTE: P2C payments (PAYMENT_QR type) are handled by p2c-worker.ts
 * which reads from 'payment.created' queue.
 * This worker handles bank outbound payouts (WITHDRAWAL_SBP, WITHDRAWAL_CARD).
 */

import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://:cw_redis_2026@localhost:6379');

// ============ CONSTANTS ============

const HOLD_TTL_MS = 60_000;
const MAX_RETRIES = 3;
const RETRY_BACKOFF = [2000, 4000, 8000]; // exponential
const RECONCILE_THRESHOLD_MS = 3600_000;  // 1h
const FIAT_POLL_INTERVAL = 30_000;        // 30s for pending fiat checks
const FIAT_POLL_MAX_ATTEMPTS = 5;         // 5 * 30s = 2.5 min before MANUAL_REVIEW

// ============ STARTUP RECOVERY ============

async function recoverInFlight() {
  console.log('[Recovery] Scanning for in-flight operations...');

  // 1. DEBIT_RESERVED > 60s without settlement
  const staleReserved = await prisma.transaction.findMany({
    where: {
      type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] },
      status: 'DEBIT_RESERVED',
      updatedAt: { lt: new Date(Date.now() - HOLD_TTL_MS) },
    },
  });

  for (const tx of staleReserved) {
    const jobStr = await redis.get(`settlement:${tx.id}`);
    if (jobStr) {
      console.log(`[Recovery] Re-enqueueing stale DEBIT_RESERVED: ${tx.id}`);
      await redis.lpush('queue:settlement', tx.id);
    } else {
      console.log(`[Recovery] Reversing orphan DEBIT_RESERVED: ${tx.id}`);
      await reversePayment(tx.id, tx.userId, tx.amount ? Number(tx.amount) : 0, Number(tx.fiatAmount) || 0, 'Orphan after worker restart');
    }
  }

  // 2. PROCESSING > 5 min
  const staleProcessing = await prisma.transaction.findMany({
    where: {
      status: 'PROCESSING',
      updatedAt: { lt: new Date(Date.now() - 5 * 60_000) },
    },
  });

  for (const tx of staleProcessing) {
    console.log(`[Recovery] Stale PROCESSING ${tx.id} — moving to MANUAL_REVIEW`);
    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        status: 'FAILED',
        metadata: {
          ...(tx.metadata as any || {}),
          failureReason: 'Stuck in PROCESSING after worker restart',
          needsManualReview: true,
          stuckAt: new Date().toISOString(),
        },
      },
    });
    // DO NOT auto-reverse PROCESSING — fiat might have been sent
    // Reconciliation job will catch this
  }

  // 3. RATE_LOCKED > 30s
  const expiredRateLocks = await prisma.transaction.findMany({
    where: {
      status: 'RATE_LOCKED',
      updatedAt: { lt: new Date(Date.now() - 35_000) }, // 35s (5s grace)
    },
  });

  for (const tx of expiredRateLocks) {
    await prisma.transaction.update({
      where: { id: tx.id },
      data: { status: 'CANCELLED' },
    });
    console.log(`[Recovery] Expired RATE_LOCKED: ${tx.id}`);
  }

  console.log(`[Recovery] Done. Reserved: ${staleReserved.length}, Processing: ${staleProcessing.length}, Expired: ${expiredRateLocks.length}`);
}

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
  traceId?: string;
}

const tlog = (traceId: string | undefined, msg: string) => `[Settlement][trace:${traceId || 'n/a'}] ${msg}`;

async function processSettlement(paymentId: string) {
  // Health check: Redis must be alive
  try {
    await redis.ping();
  } catch {
    console.error('[Settlement] Redis unavailable — refusing to process');
    // Re-enqueue with delay
    setTimeout(() => redis.lpush('queue:settlement', paymentId).catch(() => {}), 5000);
    return;
  }

  const jobStr = await redis.get(`settlement:${paymentId}`);
  if (!jobStr) {
    console.log(`[Settlement] No job for ${paymentId}`);
    return;
  }

  const job: SettlementJob = JSON.parse(jobStr);

  try {
    const payment = await prisma.transaction.findUnique({ where: { id: paymentId } });
    if (!payment) return;

    // Idempotency: skip if already terminal
    if (['COMPLETED', 'CANCELLED', 'FAILED'].includes(payment.status)) {
      console.log(tlog(job.traceId, `${paymentId} already in terminal state: ${payment.status}`));
      await cleanup(job);
      return;
    }

    // Reject if not in expected state
    if (!['DEBIT_RESERVED', 'PROCESSING'].includes(payment.status)) {
      console.log(tlog(job.traceId, `${paymentId} in unexpected state: ${payment.status}`));
      return;
    }

    // Pool check BEFORE any fiat operation
    const poolOk = await checkPoolSufficient(job.fiatAmount);
    if (!poolOk) {
      console.log(tlog(job.traceId, `Pool insufficient for ${paymentId}. Reversing.`));
      await reversePayment(paymentId, job.userId, job.cryptoAmount, job.fiatAmount, 'Fiat pool insufficient', job.traceId);
      return;
    }

    // Transition to PROCESSING (atomic)
    await prisma.transaction.update({
      where: { id: paymentId },
      data: { status: 'PROCESSING' },
    });

    // Send fiat
    const fiatResult = await sendFiat({
      amount: job.fiatAmount,
      recipient: job.recipient,
      reference: paymentId,
    });

    if (fiatResult.success) {
      await settleSuccess(paymentId, job, fiatResult.txId!);
    } else if (fiatResult.pending) {
      // Fiat sent but not confirmed yet — poll for callback
      await handlePendingFiat(paymentId, job, fiatResult.txId || '');
    } else {
      await handleFiatFailure(paymentId, job, fiatResult.error || 'Unknown error');
    }
  } catch (error: any) {
    console.error(`[Settlement] Error processing ${paymentId}:`, error);
    await handleFiatFailure(paymentId, job, `System error: ${error.message}`);
  }
}

// ============ SUCCESS ============

async function settleSuccess(paymentId: string, job: SettlementJob, fiatTxId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.transaction.update({
      where: { id: paymentId },
      data: {
        status: 'COMPLETED',
        metadata: {
          fiatTxId,
          settledAt: Date.now(),
        },
      },
    });

    // Audit: SETTLE entry
    const lastEntry = await tx.ledgerEntry.findFirst({
      where: { userId: job.userId, walletId: job.walletId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { balance: true },
    });
    const balance = lastEntry ? Number(lastEntry.balance) : 0;

    await tx.ledgerEntry.create({
      data: {
        userId: job.userId,
        walletId: job.walletId,
        type: 'DEBIT',
        amount: 0,
        balance,
        reference: `settle:${paymentId}`,
        metadata: { subtype: 'SETTLE', fiatAmount: job.fiatAmount, fiatTxId },
      },
    }).catch(() => {}); // Idempotent
  });

  await cleanup(job);
  console.log(tlog(job.traceId, `✅ ${paymentId} settled. Fiat: ${job.fiatAmount} RUB → ${job.recipient}`));
}

// ============ PENDING FIAT (callback not yet received) ============

async function handlePendingFiat(paymentId: string, job: SettlementJob, fiatTxId: string) {
  console.log(tlog(job.traceId, `⏳ ${paymentId} fiat sent, waiting for confirmation...`));

  let attempts = 0;
  const pollKey = `fiat_poll:${paymentId}`;
  await redis.set(pollKey, JSON.stringify({ fiatTxId, attempts: 0 }), 'EX', 600);

  // Schedule polling (will be picked up by the fiat confirmation poller)
  await redis.lpush('queue:fiat_confirm', paymentId);
}

// ============ FIAT FAILURE ============

async function handleFiatFailure(paymentId: string, job: SettlementJob, error: string) {
  if (job.retryCount < MAX_RETRIES) {
    job.retryCount++;
    await redis.set(`settlement:${paymentId}`, JSON.stringify(job), 'EX', 600);

    const backoff = RETRY_BACKOFF[job.retryCount - 1] || 8000;
    console.log(tlog(job.traceId, `⚠️ ${paymentId} retry ${job.retryCount}/${MAX_RETRIES} in ${backoff}ms. Error: ${error}`));

    setTimeout(() => redis.lpush('queue:settlement', paymentId).catch(() => {}), backoff);
  } else {
    console.log(tlog(job.traceId, `❌ ${paymentId} max retries exceeded. Reversing.`));
    await reversePayment(paymentId, job.userId, job.cryptoAmount, job.fiatAmount, `Max retries: ${error}`, job.traceId);
  }
}

// ============ REVERSE ============

async function reversePayment(
  paymentId: string,
  userId: string,
  cryptoAmount: number,
  fiatAmount: number,
  reason: string,
  traceId?: string,
) {
  try {
    await prisma.$transaction(async (tx) => {
      // Get wallet from the original transaction
      const payment = await tx.transaction.findUnique({ where: { id: paymentId } });
      if (!payment) return;

      // Don't reverse if already terminal
      if (['COMPLETED', 'CANCELLED'].includes(payment.status)) return;

      // Find the HOLD entry to get walletId
      const holdEntry = await tx.ledgerEntry.findFirst({
        where: { reference: `hold:${paymentId}` },
      });

      if (holdEntry) {
        // Create RELEASE entry (restore balance)
        const lastEntry = await tx.ledgerEntry.findFirst({
          where: { userId, walletId: holdEntry.walletId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { balance: true },
        });
        const balance = lastEntry ? Number(lastEntry.balance) : 0;

        await tx.ledgerEntry.create({
          data: {
            userId,
            walletId: holdEntry.walletId,
            type: 'CREDIT',
            amount: cryptoAmount,
            balance: balance + cryptoAmount,
            reference: `release:${paymentId}`,
            metadata: { subtype: 'RELEASE', reason, paymentId },
          },
        }).catch(() => {}); // Idempotent
      }

      // Update transaction status
      await tx.transaction.update({
        where: { id: paymentId },
        data: {
          status: 'CANCELLED',
          metadata: { failureReason: reason, reversedAt: Date.now() },
        },
      });
    });

    // Release limits
    const today = new Date().toISOString().slice(0, 10);
    const month = new Date().toISOString().slice(0, 7);
    await redis.incrbyfloat(`daily_used:${userId}:${today}`, -fiatAmount).catch(() => {});
    await redis.incrbyfloat(`monthly_used:${userId}:${month}`, -fiatAmount).catch(() => {});

    // Release locks
    await redis.del(`payment_lock:${userId}`).catch(() => {});
    await redis.del(`settlement:${paymentId}`).catch(() => {});

    console.log(tlog(traceId, `🔄 ${paymentId} REVERSED. Reason: ${reason}`));
  } catch (err) {
    console.error(tlog(traceId, `CRITICAL: Failed to reverse ${paymentId}:`), err);
    // Tag for manual review
    await prisma.transaction.update({
      where: { id: paymentId },
      data: {
        metadata: {
          failureReason: `Reverse failed: ${reason}`,
          needsManualReview: true,
          reverseError: (err as Error).message,
        },
      },
    }).catch(() => {});
  }
}

// ============ POOL CHECK ============

async function checkPoolSufficient(amount: number): Promise<boolean> {
  const poolStr = await redis.get('fiat_pool:balance');
  if (!poolStr) return true; // No tracking = no blocking (dev mode)

  const pool = parseFloat(poolStr);
  return pool >= amount;
}

// ============ CLEANUP ============

async function cleanup(job: SettlementJob) {
  await redis.del(`payment_lock:${job.userId}`).catch(() => {});
  await redis.del(`settlement:${job.paymentId}`).catch(() => {});
}

// ============ HOLD EXPIRY CHECKER ============

async function checkExpiredHolds() {
  const cutoff = new Date(Date.now() - HOLD_TTL_MS);

  const expired = await prisma.transaction.findMany({
    where: {
      type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] },
      status: 'DEBIT_RESERVED',
      updatedAt: { lt: cutoff },
    },
  });

  for (const tx of expired) {
    const jobStr = await redis.get(`settlement:${tx.id}`);
    if (jobStr) {
      const job: SettlementJob = JSON.parse(jobStr);
      // Don't reverse if still in retry queue
      if (job.retryCount < MAX_RETRIES) continue;
    }

    await reversePayment(
      tx.id,
      tx.userId,
      Number(tx.amount),
      Number(tx.fiatAmount) || 0,
      'Hold expired (TTL)',
    );
  }
}

// ============ FIAT CONFIRMATION POLLER ============

async function pollFiatConfirmation() {
  const item = await redis.brpop('queue:fiat_confirm', 1);
  if (!item) return;

  const [, paymentId] = item;
  const pollStr = await redis.get(`fiat_poll:${paymentId}`);
  if (!pollStr) return;

  const pollData = JSON.parse(pollStr);

  // TODO: Call bank API to check payment status
  // const bankStatus = await bankApi.checkStatus(pollData.fiatTxId);
  // For now: simulate
  const confirmed = Math.random() > 0.3; // 70% confirm rate per poll

  if (confirmed) {
    const jobStr = await redis.get(`settlement:${paymentId}`);
    if (jobStr) {
      const job: SettlementJob = JSON.parse(jobStr);
      await settleSuccess(paymentId, job, pollData.fiatTxId);
    }
    await redis.del(`fiat_poll:${paymentId}`);
  } else {
    pollData.attempts++;

    if (pollData.attempts >= FIAT_POLL_MAX_ATTEMPTS) {
      // Move to manual review (DO NOT auto-reverse — fiat may have been sent)
      await prisma.transaction.update({
        where: { id: paymentId },
        data: {
          status: 'FAILED',
          metadata: {
            failureReason: 'Fiat confirmation timeout',
            fiatTxId: pollData.fiatTxId,
            needsManualReview: true,
          },
        },
      });
      console.log(`[Settlement] ⚠️ ${paymentId} → MANUAL_REVIEW (fiat sent but no confirmation)`);
      await redis.del(`fiat_poll:${paymentId}`);
    } else {
      await redis.set(`fiat_poll:${paymentId}`, JSON.stringify(pollData), 'EX', 600);
      // Re-enqueue with delay
      setTimeout(() => redis.lpush('queue:fiat_confirm', paymentId).catch(() => {}), FIAT_POLL_INTERVAL);
    }
  }
}

// ============ FIAT GATEWAY ============

interface FiatResult {
  success: boolean;
  pending?: boolean;
  txId?: string;
  error?: string;
}

async function sendFiat(params: {
  amount: number;
  recipient: string;
  reference: string;
}): Promise<FiatResult> {
  // TODO: Replace with real bank partner API (Track A dependency)
  //
  // Real implementation:
  // const response = await bankApi.sendPayment({
  //   amount: params.amount,
  //   currency: 'RUB',
  //   recipient: params.recipient,
  //   reference: params.reference,
  //   callbackUrl: `${API_URL}/webhook/bank`,
  // });
  //
  // return {
  //   success: response.status === 'completed',
  //   pending: response.status === 'pending',
  //   txId: response.transactionId,
  //   error: response.errorMessage,
  // };

  // STUB: Simulate realistic bank behavior
  await new Promise((r) => setTimeout(r, 300 + Math.random() * 700));

  const roll = Math.random();
  if (roll > 0.1) {
    // 90% immediate success
    return {
      success: true,
      txId: `FIAT_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    };
  } else if (roll > 0.02) {
    // 8% pending (callback expected)
    return {
      success: false,
      pending: true,
      txId: `FIAT_PENDING_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    };
  } else {
    // 2% hard failure
    return {
      success: false,
      error: 'Bank partner error: insufficient funds on settlement account',
    };
  }
}

// ============ MAIN ============

async function main() {
  console.log('💳 Settlement Worker started (production grade)');

  // 1. Recovery: scan for in-flight operations
  await recoverInFlight();

  // 2. Main settlement queue
  const processLoop = async () => {
    while (true) {
      try {
        const item = await redis.brpop('queue:settlement', 5);
        if (item) {
          const [, paymentId] = item;
          await processSettlement(paymentId);
        }
      } catch (err) {
        console.error('[Settlement] Queue error:', err);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  };

  // 3. Hold expiry (every 10s)
  setInterval(checkExpiredHolds, 10_000);

  // 4. Fiat confirmation poller (every 5s)
  setInterval(pollFiatConfirmation, 5_000);

  // 5. Reconcile stuck PROCESSING/FIAT_SENT (every 5 min)
  setInterval(async () => {
    const stuck = await prisma.transaction.count({
      where: {
        status: 'PROCESSING',
        updatedAt: { lt: new Date(Date.now() - RECONCILE_THRESHOLD_MS) },
      },
    });
    if (stuck > 0) {
      console.log(`[Reconcile] ⚠️ ${stuck} stuck PROCESSING transactions (> 1h)`);
    }
  }, 5 * 60_000);

  processLoop();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
