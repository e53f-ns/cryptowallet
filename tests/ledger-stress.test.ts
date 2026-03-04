import { PrismaService } from '../apps/api/src/common/prisma.service';
import { RedisService } from '../apps/api/src/common/redis.service';
import { LedgerService } from '../apps/api/src/wallet/ledger.service';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const TEST_PREFIX = `ldg_stress_${Date.now()}_`;

async function run() {
  const prisma = new PrismaService();
  const redis = new RedisService();
  await prisma.onModuleInit();
  await redis.onModuleInit();

  const ledger = new LedgerService(prisma, redis);

  const users: Array<{ userId: string; walletId: string }> = [];

  // 10 users, each with one wallet and initial credit
  for (let i = 0; i < 10; i++) {
    const userId = `${TEST_PREFIX}u${i}`;
    const walletId = `${TEST_PREFIX}w${i}`;

    await prisma.user.create({
      data: {
        id: userId,
        telegramId: `${TEST_PREFIX}tg${i}`,
        limits: { create: { dailyReset: new Date(), monthlyReset: new Date() } },
      },
    });

    await prisma.wallet.create({
      data: {
        id: walletId,
        userId,
        network: 'TRON_USDT',
        address: `T${TEST_PREFIX}${i}`,
      },
    });

    await ledger.credit({
      userId,
      walletId,
      amount: 200,
      reference: `${TEST_PREFIX}seed:${i}`,
      metadata: { subtype: 'SEED' },
    });

    users.push({ userId, walletId });
  }

  // 1000 concurrent operations across users
  const ops: Promise<any>[] = [];
  for (let i = 0; i < 1000; i++) {
    const u = users[i % users.length];
    const amount = (i % 5) + 1;

    // deterministic mix: debit / credit / hold+release
    if (i % 10 < 4) {
      ops.push(
        ledger.debit({
          userId: u.userId,
          walletId: u.walletId,
          amount,
          reference: `${TEST_PREFIX}debit:${i}`,
        }).catch(() => null),
      );
    } else if (i % 10 < 8) {
      ops.push(
        ledger.credit({
          userId: u.userId,
          walletId: u.walletId,
          amount,
          reference: `${TEST_PREFIX}credit:${i}`,
        }).catch(() => null),
      );
    } else {
      ops.push((async () => {
        const holdRef = `${TEST_PREFIX}hold:${i}`;
        const relRef = `${TEST_PREFIX}release:${i}`;
        const h = await ledger.hold({
          userId: u.userId,
          walletId: u.walletId,
          amount,
          reference: holdRef,
          metadata: { subtype: 'HOLD' },
        }).catch(() => null as any);
        if (h && !h.isDuplicate) {
          await ledger.release({
            userId: u.userId,
            walletId: u.walletId,
            amount,
            reference: relRef,
            holdReference: holdRef,
            metadata: { subtype: 'RELEASE' },
          }).catch(() => null);
        }
      })());
    }
  }

  await Promise.all(ops);

  // Invariant checks
  for (const u of users) {
    const credits = await prisma.ledgerEntry.aggregate({
      where: { userId: u.userId, walletId: u.walletId, type: 'CREDIT' },
      _sum: { amount: true },
    });
    const debits = await prisma.ledgerEntry.aggregate({
      where: { userId: u.userId, walletId: u.walletId, type: 'DEBIT' },
      _sum: { amount: true },
    });

    const computed = Number(credits._sum.amount || 0) - Number(debits._sum.amount || 0);
    assert(computed >= 0, `invariant violated: negative computed balance for ${u.userId}`);

    const last = await prisma.ledgerEntry.findFirst({
      where: { userId: u.userId, walletId: u.walletId },
      orderBy: { createdAt: 'desc' },
      select: { balance: true },
    });

    const lastBalance = Number(last?.balance || 0);
    assert(Math.abs(lastBalance - computed) < 0.000001, `invariant violated: last balance mismatch for ${u.userId}`);
  }

  await prisma.$disconnect();
  await redis.onModuleDestroy();
  console.log('Ledger stress (1000 ops, multi-user): PASS');
}

run().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
