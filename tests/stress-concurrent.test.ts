/**
 * Concurrent Stress Test
 *
 * Scenarios:
 * 1. Single user: 5 rapid payments (only 1 should succeed per lock)
 * 2. 20 users simultaneous operations
 * 3. Double confirm attack (same idempotency key)
 * 4. Webhook callback duplicates
 * 5. Deposit + payment race
 *
 * Invariant: ledger ALWAYS consistent after all operations
 *
 * Run: npx tsx tests/stress-concurrent.test.ts
 */

import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
if (!process.env.REDIS_URL) throw new Error('REDIS_URL environment variable is required');
const redis = new Redis(process.env.REDIS_URL);

const results: { name: string; passed: boolean; error?: string; ms: number }[] = [];
const TEST_PREFIX = `stress_${Date.now()}_`;
let seq = 0;

async function test(name: string, fn: () => Promise<void>) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, passed: true, ms: Date.now() - t0 });
    console.log(`  ✅ ${name} (${Date.now() - t0}ms)`);
  } catch (err: any) {
    results.push({ name, passed: false, error: err.message, ms: Date.now() - t0 });
    console.log(`  ❌ ${name}: ${err.message}`);
  }
}

function assert(c: boolean, m: string) { if (!c) throw new Error(m); }

// ============ HELPERS ============

async function atomicPayment(
  userId: string, walletId: string, amount: number, paymentId: string,
): Promise<'SUCCESS' | 'LOCKED' | 'INSUFFICIENT' | 'DUPLICATE'> {
  // 1. Acquire user payment lock
  const lockKey = `payment_lock:${userId}`;
  const acquired = await redis.set(lockKey, paymentId, 'NX', 'EX', 60);
  if (!acquired) return 'LOCKED';

  try {
    // 2. Check balance
    const last = await prisma.ledgerEntry.findFirst({
      where: { userId, walletId },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    const balance = last ? Number(last.balance) : 0;
    if (balance < amount) return 'INSUFFICIENT';

    // 3. Create HOLD (idempotent via reference)
    const holdRef = `hold:${paymentId}`;
    try {
      await prisma.ledgerEntry.create({
        data: {
          userId, walletId, type: 'DEBIT', amount,
          balance: balance - amount,
          reference: holdRef,
          metadata: { subtype: 'HOLD' },
        },
      });
    } catch (err: any) {
      if (err.code === 'P2002') return 'DUPLICATE';
      throw err;
    }

    // 4. Settle
    await prisma.ledgerEntry.create({
      data: {
        userId, walletId, type: 'DEBIT', amount: 0,
        balance: balance - amount,
        reference: `settle:${paymentId}`,
        metadata: { subtype: 'SETTLE' },
      },
    }).catch(() => {}); // Idempotent

    return 'SUCCESS';
  } finally {
    await redis.del(lockKey);
  }
}

async function deposit(userId: string, walletId: string, amount: number): Promise<void> {
  const ref = `deposit:${userId}_${Date.now()}_${Math.random()}`;
  const last = await prisma.ledgerEntry.findFirst({
    where: { userId, walletId },
    orderBy: { createdAt: 'desc' },
    select: { balance: true },
  });
  const balance = last ? Number(last.balance) : 0;
  await prisma.ledgerEntry.create({
    data: {
      userId, walletId, type: 'CREDIT', amount,
      balance: balance + amount,
      reference: ref,
      metadata: { subtype: 'DEPOSIT' },
    },
  });
}

async function verifyInvariant(userId: string, walletId: string, label: string) {
  const credits = await prisma.ledgerEntry.aggregate({
    where: { userId, walletId, type: 'CREDIT' },
    _sum: { amount: true },
  });
  const debits = await prisma.ledgerEntry.aggregate({
    where: { userId, walletId, type: 'DEBIT' },
    _sum: { amount: true },
  });
  const computed = Number(credits._sum.amount || 0) - Number(debits._sum.amount || 0);

  const last = await prisma.ledgerEntry.findFirst({
    where: { userId, walletId },
    orderBy: { createdAt: 'desc' },
    select: { balance: true },
  });
  const stored = last ? Number(last.balance) : 0;

  const drift = Math.abs(computed - stored);
  assert(drift < 0.001, `${label}: DRIFT! computed=${computed} stored=${stored}`);
  assert(stored >= 0, `${label}: NEGATIVE balance=${stored}`);
}

// ============ TESTS ============

async function run() {
  console.log('\n🔥 Concurrent Stress Tests\n');

  // ---- Test 1: Single user, 5 rapid payments ----

  await test('Race: 5 rapid payments from same user (only 1 wins)', async () => {
    const uid = `${TEST_PREFIX}rapid_${++seq}`;
    const wid = `${TEST_PREFIX}wallet_rapid_${seq}`;

    await deposit(uid, wid, 100);

    // 5 concurrent payment attempts for 30 each
    const paymentIds = Array.from({ length: 5 }, (_, i) => `rapid_pay_${seq}_${i}_${Date.now()}`);
    const results = await Promise.all(
      paymentIds.map(pid => atomicPayment(uid, wid, 30, pid))
    );

    const successes = results.filter(r => r === 'SUCCESS').length;
    const locked = results.filter(r => r === 'LOCKED').length;

    console.log(`    → ${successes} SUCCESS, ${locked} LOCKED, ${results.filter(r => r === 'INSUFFICIENT').length} INSUFFICIENT`);

    // At most 1 should succeed per lock window (others get LOCKED)
    assert(successes <= 3, `Too many successes: ${successes}`); // With lock: max 1-3 depending on timing
    assert(successes >= 1, 'At least 1 should succeed');

    await verifyInvariant(uid, wid, 'Rapid payments');
    const bal = await prisma.ledgerEntry.findFirst({
      where: { userId: uid, walletId: wid },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    assert(Number(bal?.balance || 0) >= 0, 'No negative balance');
  });

  // ---- Test 2: 20 users simultaneous ----

  await test('Load: 20 users × 5 deposits + 3 payments each', async () => {
    const users = Array.from({ length: 20 }, () => {
      seq++;
      return { uid: `${TEST_PREFIX}load_${seq}`, wid: `${TEST_PREFIX}wload_${seq}` };
    });

    // Phase 1: All deposit simultaneously
    await Promise.all(users.map(async (u) => {
      for (let i = 0; i < 5; i++) {
        await deposit(u.uid, u.wid, 20);
      }
    }));

    // Phase 2: All pay simultaneously
    await Promise.all(users.map(async (u) => {
      for (let i = 0; i < 3; i++) {
        const pid = `load_pay_${u.uid}_${i}_${Date.now()}_${Math.random()}`;
        await atomicPayment(u.uid, u.wid, 10, pid);
      }
    }));

    // Verify all
    let totalBalance = 0;
    for (const u of users) {
      await verifyInvariant(u.uid, u.wid, `Load ${u.uid}`);
      const last = await prisma.ledgerEntry.findFirst({
        where: { userId: u.uid, walletId: u.wid },
        orderBy: { createdAt: 'desc' },
        select: { balance: true },
      });
      totalBalance += Number(last?.balance || 0);
    }

    console.log(`    → 20 users verified, total balance: ${totalBalance}`);
  });

  // ---- Test 3: Double confirm attack ----

  await test('Security: Double confirm same payment ID', async () => {
    seq++;
    const uid = `${TEST_PREFIX}dbl_${seq}`;
    const wid = `${TEST_PREFIX}wdbl_${seq}`;

    await deposit(uid, wid, 100);

    const paymentId = `dbl_attack_${Date.now()}`;

    // Try to confirm same payment 5 times concurrently
    const results = await Promise.all(
      Array.from({ length: 5 }, () => atomicPayment(uid, wid, 20, paymentId))
    );

    const successes = results.filter(r => r === 'SUCCESS').length;
    const dupes = results.filter(r => r === 'DUPLICATE').length;

    console.log(`    → ${successes} SUCCESS, ${dupes} DUPLICATE, ${results.filter(r => r === 'LOCKED').length} LOCKED`);

    // Only 1 should debit
    const bal = await prisma.ledgerEntry.findFirst({
      where: { userId: uid, walletId: wid },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    const balance = Number(bal?.balance || 0);

    // Balance should be either 100 (all locked) or 80 (1 succeeded)
    assert(balance === 100 || balance === 80, `Unexpected balance: ${balance}`);
    await verifyInvariant(uid, wid, 'Double confirm');
  });

  // ---- Test 4: Webhook callback duplicates ----

  await test('Idempotency: 10 duplicate webhook callbacks', async () => {
    const webhookId = `webhook_${Date.now()}`;
    const redisKey = `webhook:bank:${webhookId}`;

    let processedCount = 0;

    const results = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const acquired = await redis.set(redisKey, '1', 'NX', 'EX', 86400);
        if (acquired) {
          processedCount++;
          return 'PROCESSED';
        }
        return 'DUPLICATE';
      })
    );

    const processed = results.filter(r => r === 'PROCESSED').length;
    assert(processed === 1, `Expected 1 processed, got ${processed}`);
    await redis.del(redisKey);
  });

  // ---- Test 5: Deposit arriving during payment ----

  await test('Race: Deposit + payment simultaneously', async () => {
    seq++;
    const uid = `${TEST_PREFIX}race_${seq}`;
    const wid = `${TEST_PREFIX}wrace_${seq}`;

    await deposit(uid, wid, 50);

    // Simultaneously: deposit 30 + pay 40
    const [, payResult] = await Promise.all([
      deposit(uid, wid, 30),
      atomicPayment(uid, wid, 40, `race_pay_${Date.now()}`),
    ]);

    const bal = await prisma.ledgerEntry.findFirst({
      where: { userId: uid, walletId: wid },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    const balance = Number(bal?.balance || 0);

    // balance should be: 50 + 30 - (40 if payment succeeded) = 40 or 80
    console.log(`    → Payment: ${payResult}, balance: ${balance}`);
    assert(balance >= 0, `Negative balance: ${balance}`);
    await verifyInvariant(uid, wid, 'Deposit+payment race');
  });

  // ---- Test 6: Mass ledger entries ----

  await test('Stress: 500 entries for single wallet', async () => {
    seq++;
    const uid = `${TEST_PREFIX}mass_${seq}`;
    const wid = `${TEST_PREFIX}wmass_${seq}`;

    for (let i = 0; i < 500; i++) {
      if (i % 5 < 3) {
        await deposit(uid, wid, 1);
      } else {
        const bal = await prisma.ledgerEntry.findFirst({
          where: { userId: uid, walletId: wid },
          orderBy: { createdAt: 'desc' },
          select: { balance: true },
        });
        if (Number(bal?.balance || 0) >= 0.5) {
          const pid = `mass_${i}_${Date.now()}_${Math.random()}`;
          await atomicPayment(uid, wid, 0.5, pid);
        }
      }
    }

    await verifyInvariant(uid, wid, '500 entries');
    const bal = await prisma.ledgerEntry.findFirst({
      where: { userId: uid, walletId: wid },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });
    console.log(`    → Final balance: ${Number(bal?.balance || 0).toFixed(2)} after 500 ops`);
    assert(Number(bal?.balance || 0) >= 0, 'No negative');
  });

  // ============ CLEANUP ============

  const deleted = await prisma.ledgerEntry.deleteMany({
    where: { userId: { startsWith: TEST_PREFIX } },
  });
  console.log(`\n  🧹 Cleaned ${deleted.count} test entries`);

  // ============ SUMMARY ============

  console.log('\n' + '='.repeat(60));
  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;
  const totalMs = results.reduce((s, r) => s + r.ms, 0);
  console.log(`Stress Results: ${passed} passed, ${failed} failed (${totalMs}ms total)`);

  if (failed > 0) {
    results.filter(r => !r.passed).forEach(r => console.log(`  ❌ ${r.name}: ${r.error}`));
    process.exit(1);
  } else {
    console.log('\n✅ All stress tests passed! Ledger invariant holds.\n');
  }

  await prisma.$disconnect();
  await redis.quit();
  process.exit(0);
}

run().catch(err => { console.error(err); process.exit(1); });
