/**
 * Deposit Monitor Worker
 *
 * Polls blockchain networks for incoming deposits to user wallets.
 * Idempotent: same txHash will never be credited twice (unique reference in ledger).
 *
 * Flow:
 * 1. Fetch all active DepositWatch records
 * 2. For each address, check for new transactions since lastBlockNum
 * 3. For confirmed TXs (meeting confirmation policy):
 *    a. Create Transaction record (status: CONFIRMED)
 *    b. Credit ledger (idempotent by reference "deposit:{txHash}")
 *    c. Update DepositWatch.lastBlockNum
 * 4. For pending TXs:
 *    a. Create/update Transaction record (status: PENDING)
 *    b. DO NOT credit ledger yet
 */

import { PrismaClient, Network } from '@prisma/client';

const prisma = new PrismaClient();

// Confirmation policies
const CONFIRMATION_POLICY: Record<string, number> = {
  TRON_USDT: 19, // ~57 seconds
  TON: 1,        // ~5 seconds (instant finality)
};

const POLL_INTERVAL: Record<string, number> = {
  TRON_USDT: 3000, // 3 sec
  TON: 5000,       // 5 sec
};

const MAX_WAIT_MS: Record<string, number> = {
  TRON_USDT: 10 * 60 * 1000, // 10 min
  TON: 5 * 60 * 1000,        // 5 min
};

// ============ TRON MONITOR ============

interface TronTransaction {
  txHash: string;
  from: string;
  to: string;
  amount: number; // in USDT (6 decimals)
  blockNumber: number;
  confirmations: number;
  timestamp: number;
}

async function fetchTronTransactions(
  address: string,
  sinceBlock: bigint,
): Promise<TronTransaction[]> {
  const TRONGRID_API = process.env.TRON_FULL_NODE || 'https://api.trongrid.io';
  const API_KEY = process.env.TRON_API_KEY || '';

  try {
    // TRC-20 transfers for USDT contract
    const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const url = `${TRONGRID_API}/v1/accounts/${address}/transactions/trc20?contract_address=${USDT_CONTRACT}&min_timestamp=${Number(sinceBlock)}&limit=50`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (API_KEY) headers['TRON-PRO-API-KEY'] = API_KEY;

    const response = await fetch(url, { headers });
    if (!response.ok) return [];

    const data = await response.json();

    return (data.data || [])
      .filter((tx: any) => tx.to === address)
      .map((tx: any) => ({
        txHash: tx.transaction_id,
        from: tx.from,
        to: tx.to,
        amount: Number(tx.value) / 1e6, // USDT has 6 decimals
        blockNumber: tx.block_timestamp,
        confirmations: 20, // TronGrid returns confirmed TXs
        timestamp: tx.block_timestamp,
      }));
  } catch (error) {
    console.error(`[TRON] Error fetching transactions for ${address}:`, error);
    return [];
  }
}

// ============ TON MONITOR ============

interface TonTransaction {
  txHash: string;
  from: string;
  to: string;
  amount: number; // in TON (9 decimals)
  lt: bigint;
  confirmations: number;
  timestamp: number;
}

async function fetchTonTransactions(
  address: string,
  sinceLt: bigint,
): Promise<TonTransaction[]> {
  const TON_CENTER = 'https://toncenter.com/api/v2';
  const API_KEY = process.env.TON_CENTER_API_KEY || '';

  try {
    const url = `${TON_CENTER}/getTransactions?address=${address}&limit=50&lt=${sinceLt}&archival=true`;
    const headers: Record<string, string> = {};
    if (API_KEY) headers['X-API-Key'] = API_KEY;

    const response = await fetch(url, { headers });
    if (!response.ok) return [];

    const data = await response.json();

    return (data.result || [])
      .filter((tx: any) => tx.in_msg?.value && Number(tx.in_msg.value) > 0)
      .map((tx: any) => ({
        txHash: tx.transaction_id?.hash || `${tx.utime}_${tx.lt}`,
        from: tx.in_msg.source,
        to: address,
        amount: Number(tx.in_msg.value) / 1e9, // TON has 9 decimals
        lt: BigInt(tx.lt),
        confirmations: 1, // TON has instant finality
        timestamp: tx.utime * 1000,
      }));
  } catch (error) {
    console.error(`[TON] Error fetching transactions for ${address}:`, error);
    return [];
  }
}

// ============ DEPOSIT PROCESSOR ============

async function processDeposit(
  tx: { txHash: string; amount: number; confirmations: number; from: string },
  watch: { userId: string; walletId: string; network: Network },
) {
  const requiredConfs = CONFIRMATION_POLICY[watch.network];
  const reference = `deposit:${tx.txHash}`;

  // Check if we already have this transaction
  const existing = await prisma.transaction.findUnique({
    where: { txHash: tx.txHash },
  });

  if (tx.confirmations >= requiredConfs) {
    // CONFIRMED — credit ledger

    if (existing?.status === 'COMPLETED') {
      // Already processed — skip (idempotent)
      return;
    }

    // Upsert transaction
    await prisma.transaction.upsert({
      where: { txHash: tx.txHash },
      create: {
        userId: watch.userId,
        type: 'DEPOSIT',
        status: 'COMPLETED',
        network: watch.network,
        amount: tx.amount,
        txHash: tx.txHash,
        confirmations: tx.confirmations,
        metadata: { from: tx.from },
      },
      update: {
        status: 'COMPLETED',
        confirmations: tx.confirmations,
      },
    });

    // Credit ledger (idempotent by unique reference)
    try {
      const lastEntry = await prisma.ledgerEntry.findFirst({
        where: { userId: watch.userId, walletId: watch.walletId },
        orderBy: { createdAt: 'desc' },
        select: { balance: true },
      });

      const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;
      const newBalance = currentBalance + tx.amount;

      await prisma.ledgerEntry.create({
        data: {
          userId: watch.userId,
          walletId: watch.walletId,
          type: 'CREDIT',
          amount: tx.amount,
          balance: newBalance,
          reference,
          txHash: tx.txHash,
          metadata: { from: tx.from, confirmations: tx.confirmations },
        },
      });

      console.log(
        `[${watch.network}] ✅ Credited ${tx.amount} to user ${watch.userId} | tx: ${tx.txHash}`,
      );
    } catch (error: any) {
      if (error.code === 'P2002') {
        // Duplicate reference — already credited, skip
        console.log(
          `[${watch.network}] ⏭ Already credited tx: ${tx.txHash} (idempotent skip)`,
        );
      } else {
        throw error;
      }
    }
  } else {
    // PENDING — just record the transaction, don't credit
    if (!existing) {
      await prisma.transaction.create({
        data: {
          userId: watch.userId,
          type: 'DEPOSIT',
          status: 'PENDING',
          network: watch.network,
          amount: tx.amount,
          txHash: tx.txHash,
          confirmations: tx.confirmations,
          metadata: { from: tx.from },
        },
      });

      console.log(
        `[${watch.network}] ⏳ Pending deposit ${tx.amount} for user ${watch.userId} (${tx.confirmations}/${requiredConfs} confs)`,
      );
    } else {
      // Update confirmation count
      await prisma.transaction.update({
        where: { txHash: tx.txHash },
        data: { confirmations: tx.confirmations },
      });
    }
  }
}

// ============ MAIN LOOP ============

async function pollNetwork(network: Network) {
  const watches = await prisma.depositWatch.findMany({
    where: { network, isActive: true },
  });

  if (watches.length === 0) return;

  console.log(`[${network}] Polling ${watches.length} addresses...`);

  for (const watch of watches) {
    try {
      let transactions: any[];

      if (network === 'TRON_USDT') {
        transactions = await fetchTronTransactions(
          watch.address,
          watch.lastBlockNum,
        );
      } else if (network === 'TON') {
        transactions = await fetchTonTransactions(
          watch.address,
          watch.lastBlockNum,
        );
      } else {
        continue;
      }

      for (const tx of transactions) {
        await processDeposit(tx, {
          userId: watch.userId,
          walletId: watch.walletId,
          network,
        });
      }

      // Update last checked
      if (transactions.length > 0) {
        const maxBlock =
          network === 'TON'
            ? Math.max(...transactions.map((t: any) => Number(t.lt)))
            : Math.max(...transactions.map((t: any) => t.blockNumber));

        await prisma.depositWatch.update({
          where: { id: watch.id },
          data: {
            lastBlockNum: BigInt(maxBlock),
            lastCheckedAt: new Date(),
          },
        });
      }
    } catch (error) {
      console.error(`[${network}] Error processing ${watch.address}:`, error);
    }
  }
}

// Timeout checker: mark stale pending TXs as FAILED
async function checkTimeouts() {
  for (const [network, maxWait] of Object.entries(MAX_WAIT_MS)) {
    const cutoff = new Date(Date.now() - maxWait);

    const stale = await prisma.transaction.updateMany({
      where: {
        type: 'DEPOSIT',
        status: 'PENDING',
        network: network as Network,
        createdAt: { lt: cutoff },
      },
      data: { status: 'FAILED' },
    });

    if (stale.count > 0) {
      console.log(`[${network}] ⚠️ Marked ${stale.count} stale deposits as FAILED`);
    }
  }
}

// ============ ENTRY POINT ============

async function main() {
  console.log('🔍 Deposit Monitor Worker started');

  // Run TRON polling loop
  setInterval(() => pollNetwork('TRON_USDT'), POLL_INTERVAL.TRON_USDT);

  // Run TON polling loop
  setInterval(() => pollNetwork('TON'), POLL_INTERVAL.TON);

  // Run timeout checker every minute
  setInterval(checkTimeouts, 60_000);

  // Initial poll
  await pollNetwork('TRON_USDT');
  await pollNetwork('TON');
}

main().catch((err) => {
  console.error('Fatal error in deposit monitor:', err);
  process.exit(1);
});
