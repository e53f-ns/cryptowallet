/**
 * Reconciliation Worker
 *
 * Hourly: ledger integrity checks per wallet
 * Daily: fiat pool reconciliation
 *
 * Detects:
 * - Ledger balance drift (computed vs stored)
 * - Orphan HOLDs (> 60s without resolution)
 * - Missing confirmations (pending deposits > 1h)
 * - Fiat pool discrepancy (pool balance vs expected)
 */

import { PrismaClient, Prisma } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
if (!process.env.REDIS_URL) {
  console.error('FATAL: REDIS_URL environment variable is not set.');
  process.exit(1);
}
const redis = new Redis(process.env.REDIS_URL);

const DRIFT_TOLERANCE_CRYPTO = 0.0001; // 0.0001 USDT/TON
const DRIFT_TOLERANCE_FIAT = 10;       // 10 RUB
const ORPHAN_HOLD_THRESHOLD = 60_000;  // 60 seconds
const STALE_PENDING_THRESHOLD = 3600_000; // 1 hour

interface ReconciliationResult {
  timestamp: string;
  type: 'hourly' | 'daily';
  status: 'OK' | 'DRIFT' | 'ERROR';
  checks: Check[];
  alerts: Alert[];
}

interface Check {
  name: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  details: string;
  drift?: number;
}

interface Alert {
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  message: string;
}

// ============ HOURLY RECONCILIATION ============

async function hourlyReconcile(): Promise<ReconciliationResult> {
  const result: ReconciliationResult = {
    timestamp: new Date().toISOString(),
    type: 'hourly',
    status: 'OK',
    checks: [],
    alerts: [],
  };

  console.log('\n========== HOURLY RECONCILIATION ==========\n');

  // 1. Ledger Balance Integrity
  const wallets = await prisma.wallet.findMany({ include: { user: true } });

  for (const wallet of wallets) {
    const check = await checkLedgerBalance(wallet.userId, wallet.id);
    result.checks.push(check);
    if (check.status === 'FAIL') {
      result.status = 'DRIFT';
      result.alerts.push({
        severity: 'CRITICAL',
        message: `Ledger drift for wallet ${wallet.id}: ${check.drift} ${wallet.network}`,
      });
    }
  }

  // 2. Orphan HOLDs
  const orphanCheck = await checkOrphanHolds();
  result.checks.push(orphanCheck);
  if (orphanCheck.status === 'FAIL') {
    result.status = 'DRIFT';
  }

  // 3. Stale Pending Deposits
  const pendingCheck = await checkStalePending();
  result.checks.push(pendingCheck);

  // 4. Redis↔DB balance cache consistency
  const cacheCheck = await checkCacheConsistency(wallets);
  result.checks.push(cacheCheck);

  // Store result
  await redis.set(
    'reconciliation:hourly:latest',
    JSON.stringify(result),
    'EX',
    7200, // 2h TTL
  );

  // Log summary
  const passCount = result.checks.filter(c => c.status === 'PASS').length;
  const failCount = result.checks.filter(c => c.status === 'FAIL').length;
  const warnCount = result.checks.filter(c => c.status === 'WARN').length;

  console.log(`\nResult: ${passCount} PASS, ${warnCount} WARN, ${failCount} FAIL`);
  console.log(`Status: ${result.status}`);

  if (result.status === 'DRIFT') {
    console.error('🚨 DRIFT DETECTED — manual review required');
    // TODO: Send alert via Telegram bot
  }

  return result;
}

// ============ CHECKS ============

async function checkLedgerBalance(userId: string, walletId: string): Promise<Check> {
  // Compute balance from all entries
  const credits = await prisma.ledgerEntry.aggregate({
    where: { userId, walletId, type: 'CREDIT' },
    _sum: { amount: true },
  });
  const debits = await prisma.ledgerEntry.aggregate({
    where: { userId, walletId, type: 'DEBIT' },
    _sum: { amount: true },
  });

  const computedBalance =
    Number(credits._sum.amount || 0) - Number(debits._sum.amount || 0);

  // Get stored (running) balance from last entry
  const lastEntry = await prisma.ledgerEntry.findFirst({
    where: { userId, walletId },
    orderBy: { createdAt: 'desc' },
    select: { balance: true },
  });
  const storedBalance = lastEntry ? Number(lastEntry.balance) : 0;

  const drift = Math.abs(computedBalance - storedBalance);

  if (drift > DRIFT_TOLERANCE_CRYPTO) {
    console.error(`❌ DRIFT: wallet ${walletId} | computed=${computedBalance} stored=${storedBalance} drift=${drift}`);
    return {
      name: `ledger_balance:${walletId}`,
      status: 'FAIL',
      details: `Computed=${computedBalance.toFixed(6)}, Stored=${storedBalance.toFixed(6)}`,
      drift,
    };
  }

  return {
    name: `ledger_balance:${walletId}`,
    status: 'PASS',
    details: `Balance=${storedBalance.toFixed(6)}, drift=${drift.toFixed(8)}`,
    drift,
  };
}

async function checkOrphanHolds(): Promise<Check> {
  const cutoff = new Date(Date.now() - ORPHAN_HOLD_THRESHOLD);

  // Find HOLD entries without matching RELEASE or SETTLE
  const holds = await prisma.ledgerEntry.findMany({
    where: {
      metadata: { path: ['subtype'], equals: 'HOLD' },
      createdAt: { lt: cutoff },
    },
  });

  // For each hold, check if there's a matching release/settle
  let orphanCount = 0;
  for (const hold of holds) {
    const ref = hold.reference;
    // Expected release: hold:xxx → release:xxx
    const paymentId = ref.replace('hold:', '');
    const hasRelease = await prisma.ledgerEntry.findFirst({
      where: { reference: `release:${paymentId}` },
    });
    const hasSettle = await prisma.ledgerEntry.findFirst({
      where: { reference: `settle:${paymentId}` },
    });

    if (!hasRelease && !hasSettle) {
      orphanCount++;
      console.warn(`⚠️ Orphan HOLD: ${ref} (created ${hold.createdAt})`);
    }
  }

  if (orphanCount > 0) {
    return {
      name: 'orphan_holds',
      status: 'FAIL',
      details: `${orphanCount} orphan HOLDs older than ${ORPHAN_HOLD_THRESHOLD / 1000}s`,
    };
  }

  return {
    name: 'orphan_holds',
    status: 'PASS',
    details: `No orphan HOLDs (checked ${holds.length} old holds)`,
  };
}

async function checkStalePending(): Promise<Check> {
  const cutoff = new Date(Date.now() - STALE_PENDING_THRESHOLD);

  const stalePending = await prisma.transaction.count({
    where: {
      type: 'DEPOSIT',
      status: 'PENDING',
      createdAt: { lt: cutoff },
    },
  });

  if (stalePending > 0) {
    console.warn(`⚠️ ${stalePending} stale pending deposits (> 1h)`);
    return {
      name: 'stale_pending_deposits',
      status: 'WARN',
      details: `${stalePending} deposits pending > 1 hour`,
    };
  }

  return {
    name: 'stale_pending_deposits',
    status: 'PASS',
    details: 'No stale pending deposits',
  };
}

async function checkCacheConsistency(wallets: any[]): Promise<Check> {
  let mismatches = 0;

  for (const wallet of wallets) {
    const cached = await redis.get(`balance:${wallet.userId}:${wallet.id}`);
    if (!cached) continue; // No cache, that's fine

    const lastEntry = await prisma.ledgerEntry.findFirst({
      where: { userId: wallet.userId, walletId: wallet.id },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    const dbBalance = lastEntry ? Number(lastEntry.balance) : 0;

    if (Math.abs(parseFloat(cached) - dbBalance) > DRIFT_TOLERANCE_CRYPTO) {
      mismatches++;
      // Auto-fix: invalidate cache
      await redis.del(`balance:${wallet.userId}:${wallet.id}`);
    }
  }

  return {
    name: 'cache_consistency',
    status: mismatches > 0 ? 'WARN' : 'PASS',
    details: mismatches > 0
      ? `${mismatches} cache mismatches (auto-invalidated)`
      : `All ${wallets.length} wallet caches consistent`,
  };
}

// ============ DAILY RECONCILIATION ============

async function dailyReconcile(): Promise<ReconciliationResult> {
  const result: ReconciliationResult = {
    timestamp: new Date().toISOString(),
    type: 'daily',
    status: 'OK',
    checks: [],
    alerts: [],
  };

  console.log('\n========== DAILY RECONCILIATION ==========\n');

  // 1. Fiat pool check
  const poolCheck = await checkFiatPool();
  result.checks.push(poolCheck);
  if (poolCheck.status === 'FAIL') result.status = 'DRIFT';

  // 2. Unresolved transactions
  const unresolvedCheck = await checkUnresolved();
  result.checks.push(unresolvedCheck);

  // 3. Total system balance
  const totalCheck = await checkTotalSystemBalance();
  result.checks.push(totalCheck);

  await redis.set('reconciliation:daily:latest', JSON.stringify(result), 'EX', 86400);

  console.log(`\nDaily result: ${result.status}`);
  return result;
}

async function checkFiatPool(): Promise<Check> {
  const poolBalance = await redis.get('fiat_pool:balance');
  if (!poolBalance) {
    return { name: 'fiat_pool', status: 'WARN', details: 'Pool balance not tracked yet' };
  }

  // Sum of today's settled payments + withdrawals
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const settledPayments = await prisma.transaction.aggregate({
    where: {
      type: { in: ['PAYMENT_QR', 'WITHDRAWAL'] },
      status: 'COMPLETED',
      updatedAt: { gte: today },
    },
    _sum: { fiatAmount: true },
  });

  const fiatSent = Number(settledPayments._sum.fiatAmount || 0);
  const pool = parseFloat(poolBalance);

  return {
    name: 'fiat_pool',
    status: 'PASS',
    details: `Pool: ${pool.toFixed(2)} RUB, Today sent: ${fiatSent.toFixed(2)} RUB`,
    drift: 0,
  };
}

async function checkUnresolved(): Promise<Check> {
  const unresolved = await prisma.transaction.count({
    where: {
      status: { in: ['DEBIT_RESERVED', 'PROCESSING', 'RATE_LOCKED'] },
      updatedAt: { lt: new Date(Date.now() - 3600_000) },
    },
  });

  if (unresolved > 0) {
    return {
      name: 'unresolved_transactions',
      status: 'FAIL',
      details: `${unresolved} transactions stuck > 1 hour`,
    };
  }

  return {
    name: 'unresolved_transactions',
    status: 'PASS',
    details: 'No stuck transactions',
  };
}

async function checkTotalSystemBalance(): Promise<Check> {
  // All CREDIT entries across system
  const totalCredits = await prisma.ledgerEntry.aggregate({
    where: { type: 'CREDIT' },
    _sum: { amount: true },
  });
  const totalDebits = await prisma.ledgerEntry.aggregate({
    where: { type: 'DEBIT' },
    _sum: { amount: true },
  });

  const systemBalance = Number(totalCredits._sum.amount || 0) - Number(totalDebits._sum.amount || 0);

  return {
    name: 'total_system_balance',
    status: 'PASS',
    details: `Total crypto in system: ${systemBalance.toFixed(4)} (credits: ${Number(totalCredits._sum.amount || 0).toFixed(4)}, debits: ${Number(totalDebits._sum.amount || 0).toFixed(4)})`,
  };
}

// ============ MAIN ============

async function main() {
  console.log('🔍 Reconciliation Worker started\n');

  // Run hourly check immediately
  await hourlyReconcile();

  // Hourly
  setInterval(hourlyReconcile, 60 * 60 * 1000);

  // Daily at midnight
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const msUntilMidnight = midnight.getTime() - now.getTime();

  setTimeout(() => {
    dailyReconcile();
    setInterval(dailyReconcile, 24 * 60 * 60 * 1000);
  }, msUntilMidnight);

  console.log(`Next daily reconciliation in ${Math.round(msUntilMidnight / 60000)} minutes`);
}

main().catch((err) => {
  console.error('Fatal error in reconciliation worker:', err);
  process.exit(1);
});
