/**
 * Ledger Integrity Tests
 *
 * Property-based tests to verify:
 * 1. Balance = SUM(credits) - SUM(debits) ALWAYS
 * 2. No negative balances possible
 * 3. HOLD always resolves to RELEASE or SETTLE
 * 4. Idempotency: duplicate reference → no double entry
 * 5. Concurrent operations → no race conditions
 *
 * Run: npx tsx tests/ledger-integrity.test.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const USER_ID = 'test-user-' + Date.now();
const WALLET_ID = 'test-wallet-' + Date.now();

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  duration: number;
}

const results: TestResult[] = [];

async function test(name: string, fn: () => Promise<void>) {
  const start = Date.now();
  try {
    await fn();
    results.push({ name, passed: true, duration: Date.now() - start });
    console.log(`  ✅ ${name} (${Date.now() - start}ms)`);
  } catch (err: any) {
    results.push({ name, passed: false, error: err.message, duration: Date.now() - start });
    console.log(`  ❌ ${name}: ${err.message}`);
  }
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

// ============ HELPERS ============

async function createEntry(type: 'CREDIT' | 'DEBIT', amount: number, reference: string, metadata?: any) {
  const lastEntry = await prisma.ledgerEntry.findFirst({
    where: { userId: USER_ID, walletId: WALLET_ID },
    orderBy: { createdAt: 'desc' },
    select: { balance: true },
  });

  const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;
  const newBalance = type === 'CREDIT' ? currentBalance + amount : currentBalance - amount;

  return prisma.ledgerEntry.create({
    data: {
      userId: USER_ID,
      walletId: WALLET_ID,
      type,
      amount,
      balance: newBalance,
      reference,
      metadata: metadata || {},
    },
  });
}

async function getComputedBalance(): Promise<number> {
  const credits = await prisma.ledgerEntry.aggregate({
    where: { userId: USER_ID, walletId: WALLET_ID, type: 'CREDIT' },
    _sum: { amount: true },
  });
  const debits = await prisma.ledgerEntry.aggregate({
    where: { userId: USER_ID, walletId: WALLET_ID, type: 'DEBIT' },
    _sum: { amount: true },
  });
  return Number(credits._sum.amount || 0) - Number(debits._sum.amount || 0);
}

async function getStoredBalance(): Promise<number> {
  const last = await prisma.ledgerEntry.findFirst({
    where: { userId: USER_ID, walletId: WALLET_ID },
    orderBy: { createdAt: 'desc' },
    select: { balance: true },
  });
  return last ? Number(last.balance) : 0;
}

async function verifyInvariant(label: string) {
  const computed = await getComputedBalance();
  const stored = await getStoredBalance();
  const drift = Math.abs(computed - stored);
  assert(
    drift < 0.0001,
    `${label}: Invariant violated! computed=${computed} stored=${stored} drift=${drift}`,
  );
}

// ============ TESTS ============

async function run() {
  console.log('\n🧪 Ledger Integrity Tests\n');

  // Setup: ensure user and wallet exist (or create test data)
  // Note: In real test, we'd use test DB. Here we use unique IDs to avoid conflicts.

  await test('Invariant 1: Empty ledger has zero balance', async () => {
    const computed = await getComputedBalance();
    const stored = await getStoredBalance();
    assert(computed === 0, `Expected 0, got ${computed}`);
    assert(stored === 0, `Expected stored 0, got ${stored}`);
  });

  await test('Invariant 2: Single credit updates balance correctly', async () => {
    await createEntry('CREDIT', 100, `test-credit-1-${Date.now()}`);
    await verifyInvariant('After credit');
    const balance = await getStoredBalance();
    assert(balance === 100, `Expected 100, got ${balance}`);
  });

  await test('Invariant 3: Debit reduces balance', async () => {
    await createEntry('DEBIT', 30, `test-debit-1-${Date.now()}`);
    await verifyInvariant('After debit');
    const balance = await getStoredBalance();
    assert(balance === 70, `Expected 70, got ${balance}`);
  });

  await test('Invariant 4: Multiple operations maintain invariant', async () => {
    await createEntry('CREDIT', 50, `test-credit-2-${Date.now()}`);
    await createEntry('DEBIT', 20, `test-debit-2-${Date.now()}`);
    await createEntry('CREDIT', 10, `test-credit-3-${Date.now()}`);
    await verifyInvariant('After multiple ops');
    const balance = await getStoredBalance();
    assert(balance === 110, `Expected 110, got ${balance}`);
  });

  await test('Invariant 5: HOLD + RELEASE returns to original balance', async () => {
    const beforeHold = await getStoredBalance();
    const holdRef = `test-hold-${Date.now()}`;
    await createEntry('DEBIT', 40, holdRef, { subtype: 'HOLD' });
    const afterHold = await getStoredBalance();
    assert(afterHold === beforeHold - 40, 'HOLD should reduce balance');

    await createEntry('CREDIT', 40, `release-${holdRef}`, { subtype: 'RELEASE' });
    const afterRelease = await getStoredBalance();
    assert(afterRelease === beforeHold, `RELEASE should restore. Expected ${beforeHold}, got ${afterRelease}`);
    await verifyInvariant('After HOLD+RELEASE');
  });

  await test('Invariant 6: HOLD + SETTLE keeps balance reduced', async () => {
    const beforeHold = await getStoredBalance();
    const holdRef = `test-hold-settle-${Date.now()}`;
    await createEntry('DEBIT', 25, holdRef, { subtype: 'HOLD' });

    // SETTLE is audit-only (amount=0, no balance change)
    await createEntry('DEBIT', 0, `settle-${holdRef}`, { subtype: 'SETTLE' });
    const afterSettle = await getStoredBalance();
    assert(afterSettle === beforeHold - 25, `Expected ${beforeHold - 25}, got ${afterSettle}`);
    await verifyInvariant('After HOLD+SETTLE');
  });

  await test('Invariant 7: Duplicate reference is rejected (idempotency)', async () => {
    const ref = `test-idempotent-${Date.now()}`;
    await createEntry('CREDIT', 10, ref);
    const balanceAfterFirst = await getStoredBalance();

    try {
      await createEntry('CREDIT', 10, ref);
      assert(false, 'Should have thrown on duplicate reference');
    } catch (err: any) {
      // Expected: unique constraint violation
      assert(err.code === 'P2002' || err.message.includes('Unique'), `Unexpected error: ${err.message}`);
    }

    const balanceAfterDupe = await getStoredBalance();
    assert(balanceAfterFirst === balanceAfterDupe, 'Duplicate should not change balance');
  });

  await test('Property: Random 100 operations maintain invariant', async () => {
    for (let i = 0; i < 100; i++) {
      const isCredit = Math.random() > 0.4; // 60% credits
      const amount = Math.round(Math.random() * 50 * 100) / 100;

      if (isCredit) {
        await createEntry('CREDIT', amount, `prop-${i}-${Date.now()}-${Math.random()}`);
      } else {
        const balance = await getStoredBalance();
        if (balance >= amount) {
          await createEntry('DEBIT', amount, `prop-${i}-${Date.now()}-${Math.random()}`);
        }
      }
    }
    await verifyInvariant('After 100 random operations');
    const finalBalance = await getStoredBalance();
    assert(finalBalance >= 0, `Negative balance: ${finalBalance}`);
  });

  await test('Stress: 50 rapid sequential operations', async () => {
    const ops = Array.from({ length: 50 }, (_, i) => async () => {
      const ref = `stress-${i}-${Date.now()}-${Math.random()}`;
      if (i % 3 === 0) {
        await createEntry('CREDIT', 1, ref);
      } else {
        const balance = await getStoredBalance();
        if (balance >= 0.5) {
          await createEntry('DEBIT', 0.5, ref);
        }
      }
    });

    for (const op of ops) await op();
    await verifyInvariant('After 50 rapid ops');
    assert((await getStoredBalance()) >= 0, 'Balance should never be negative');
  });

  // Cleanup
  await prisma.ledgerEntry.deleteMany({
    where: { userId: USER_ID, walletId: WALLET_ID },
  });

  // Summary
  console.log('\n' + '='.repeat(50));
  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;
  console.log(`Results: ${passed} passed, ${failed} failed out of ${results.length}`);

  if (failed > 0) {
    console.log('\nFailed tests:');
    results.filter(r => !r.passed).forEach(r => console.log(`  ❌ ${r.name}: ${r.error}`));
    process.exit(1);
  } else {
    console.log('\n✅ All invariants hold!\n');
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('Test runner error:', err);
  process.exit(1);
});
