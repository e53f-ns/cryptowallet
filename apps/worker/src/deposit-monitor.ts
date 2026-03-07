/**
 * Deposit Monitor Worker — REAL BLOCKCHAIN
 *
 * Polls TRON (TronGrid) and TON (toncenter) for incoming deposits.
 * Credits user balance via double-entry ledger.
 *
 * Environment:
 *   TRON_NETWORK=testnet|mainnet
 *   TON_NETWORK=testnet|mainnet
 *   TRONGRID_API_KEY=xxx
 *   TONCENTER_API_KEY=xxx
 */

import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { TronProvider, TronDeposit } from './chain/tron.provider';
import { TonProvider, TonDeposit } from './chain/ton.provider';

const prisma = new PrismaClient();
if (!process.env.REDIS_URL) {
  console.error('FATAL: REDIS_URL environment variable is not set.');
  process.exit(1);
}
const redis = new Redis(process.env.REDIS_URL);

const tron = new TronProvider();
const ton = new TonProvider();

const TRON_POLL_INTERVAL = 3000;  // 3 seconds
const TON_POLL_INTERVAL = 5000;   // 5 seconds

// ============ TRON USDT MONITOR ============

async function pollTronDeposits() {
  const watches = await prisma.depositWatch.findMany({
    where: { network: 'TRON_USDT', isActive: true },
  });

  for (const watch of watches) {
    try {
      const minTimestamp = watch.lastCheckedAt.getTime();
      const transfers = await tron.getUsdtTransfers(watch.address, minTimestamp);

      for (const tx of transfers) {
        await processTronDeposit(watch, tx);
      }

      // Update last checked
      await prisma.depositWatch.update({
        where: { id: watch.id },
        data: { lastCheckedAt: new Date() },
      });
    } catch (err) {
      console.error(`[TRON Monitor] Error polling ${watch.address}:`, err);
    }
  }
}

async function processTronDeposit(
  watch: { id: string; userId: string; walletId: string; address: string },
  tx: TronDeposit,
) {
  const reference = `deposit:tron:${tx.txHash}`;
  const traceId = `dep-tron-${tx.txHash.slice(0, 12)}`;

  // Idempotency: check if already processed
  const existing = await prisma.ledgerEntry.findFirst({
    where: { reference },
  });
  if (existing) return; // Already credited

  // Check if we're tracking this tx for confirmations
  const confirmKey = `tron_confirm:${tx.txHash}`;
  const tracked = await redis.get(confirmKey);

  if (!tracked) {
    // New transaction — start tracking
    console.log(`[TRON][trace:${traceId}] New deposit detected: ${tx.txHash} | ${tx.amount} USDT → ${watch.address}`);

    await redis.set(confirmKey, JSON.stringify({
      txHash: tx.txHash,
      amount: tx.amount,
      from: tx.from,
      watchId: watch.id,
      userId: watch.userId,
      walletId: watch.walletId,
      detectedAt: Date.now(),
    }), 'EX', 3600); // TTL 1h

    // Create pending transaction
    await prisma.transaction.create({
      data: {
        userId: watch.userId,
        type: 'DEPOSIT',
        status: 'PENDING',
        network: 'TRON_USDT',
        amount: tx.amount,
        txHash: tx.txHash,
        metadata: { from: tx.from, confirmations: 0, traceId },
      },
    }).catch(() => {}); // Ignore if duplicate txHash
  }

  // Check confirmations
  const { confirmed, confirmations } = await tron.isConfirmed(tx.txHash);

  console.log(`[TRON][trace:${traceId}] ${tx.txHash}: ${confirmations}/${tron.config.confirmations} confirmations`);

  if (confirmed) {
    // Credit the balance!
    await creditDeposit({
      userId: watch.userId,
      walletId: watch.walletId,
      amount: tx.amount,
      txHash: tx.txHash,
      network: 'TRON_USDT',
      from: tx.from,
      reference,
      traceId,
    });

    await redis.del(confirmKey);
  } else {
    // Update confirmation count
    await prisma.transaction.updateMany({
      where: { txHash: tx.txHash },
      data: {
        metadata: { from: tx.from, confirmations },
      },
    });
  }
}

// ============ TON MONITOR ============

async function pollTonDeposits() {
  const watches = await prisma.depositWatch.findMany({
    where: { network: 'TON', isActive: true },
  });

  for (const watch of watches) {
    try {
      const lastLt = watch.lastBlockNum.toString();
      const deposits = await ton.getNewDeposits(watch.address, lastLt);

      for (const tx of deposits) {
        await processTonDeposit(watch, tx);
      }

      // Update last known lt
      if (deposits.length > 0) {
        const maxLt = deposits.reduce((max, d) => BigInt(d.lt) > BigInt(max) ? d.lt : max, lastLt);
        await prisma.depositWatch.update({
          where: { id: watch.id },
          data: { lastBlockNum: BigInt(maxLt), lastCheckedAt: new Date() },
        });
      } else {
        await prisma.depositWatch.update({
          where: { id: watch.id },
          data: { lastCheckedAt: new Date() },
        });
      }
    } catch (err) {
      console.error(`[TON Monitor] Error polling ${watch.address}:`, err);
    }
  }
}

async function processTonDeposit(
  watch: { id: string; userId: string; walletId: string; address: string },
  tx: TonDeposit,
) {
  const reference = `deposit:ton:${tx.lt}`;
  const traceId = `dep-ton-${String(tx.lt).slice(0, 12)}`;

  // Idempotency
  const existing = await prisma.ledgerEntry.findFirst({
    where: { reference },
  });
  if (existing) return;

  console.log(`[TON][trace:${traceId}] Deposit: ${tx.amount} TON → ${watch.address} (lt: ${tx.lt})`);

  // TON: 1 confirmation is enough
  await creditDeposit({
    userId: watch.userId,
    walletId: watch.walletId,
    amount: tx.amount,
    txHash: tx.txHash,
    network: 'TON',
    from: tx.from,
    reference,
    traceId,
  });
}

// ============ CREDIT (Ledger) ============

async function creditDeposit(params: {
  userId: string;
  walletId: string;
  amount: number;
  txHash: string;
  network: string;
  from: string;
  reference: string;
  traceId?: string;
}) {
  try {
    await prisma.$transaction(async (tx) => {
      // Get current balance
      const lastEntry = await tx.ledgerEntry.findFirst({
        where: { userId: params.userId, walletId: params.walletId },
        orderBy: { createdAt: 'desc' },
        select: { balance: true },
      });

      const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;
      const newBalance = currentBalance + params.amount;

      // Create ledger CREDIT entry
      await tx.ledgerEntry.create({
        data: {
          userId: params.userId,
          walletId: params.walletId,
          type: 'CREDIT',
          amount: params.amount,
          balance: newBalance,
          reference: params.reference,
          metadata: {
            subtype: 'DEPOSIT',
            txHash: params.txHash,
            from: params.from,
            network: params.network,
            traceId: params.traceId,
          },
        },
      });

      // Update transaction status to COMPLETED
      await tx.transaction.updateMany({
        where: { txHash: params.txHash },
        data: { status: 'COMPLETED' },
      });
    });

    // Invalidate balance cache
    await redis.del(`balance:${params.userId}:${params.walletId}`);

    console.log(`[Deposit] ✅ Credited ${params.amount} ${params.network} to user ${params.userId}`);
  } catch (err: any) {
    if (err.code === 'P2002') {
      console.log(`[Deposit] Already credited: ${params.reference}`);
    } else {
      console.error(`[Deposit] CRITICAL: Failed to credit:`, err);
    }
  }
}

// ============ MAIN LOOP ============

async function main() {
  console.log('🔗 Deposit Monitor started');
  console.log(`   TRON: ${tron.config.confirmations} confirmations, poll every ${TRON_POLL_INTERVAL}ms`);
  console.log(`   TON:  ${ton.config.confirmations} confirmation, poll every ${TON_POLL_INTERVAL}ms`);

  // TRON polling loop
  setInterval(async () => {
    try { await pollTronDeposits(); }
    catch (err) { console.error('[TRON] Poll error:', err); }
  }, TRON_POLL_INTERVAL);

  // TON polling loop
  setInterval(async () => {
    try { await pollTonDeposits(); }
    catch (err) { console.error('[TON] Poll error:', err); }
  }, TON_POLL_INTERVAL);

  // Initial poll
  await pollTronDeposits();
  await pollTonDeposits();
}

main().catch((err) => {
  console.error('Fatal error in deposit monitor:', err);
  process.exit(1);
});
