import { PrismaService } from '../apps/api/src/common/prisma.service';
import { RedisService } from '../apps/api/src/common/redis.service';
import { LedgerService } from '../apps/api/src/wallet/ledger.service';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

(async function run() {
  const prisma = new PrismaService();
  const redis = new RedisService();
  await prisma.onModuleInit();
  await redis.onModuleInit();

  const ledger = new LedgerService(prisma, redis);

  const suffix = Date.now();
  const userId = `order_user_${suffix}`;
  const walletId = `order_wallet_${suffix}`;

  await prisma.user.create({
    data: {
      id: userId,
      telegramId: `order_tg_${suffix}`,
      limits: { create: { dailyReset: new Date(), monthlyReset: new Date() } },
    },
  });

  await prisma.wallet.create({
    data: {
      id: walletId,
      userId,
      network: 'TRON_USDT',
      address: `TORDER${suffix}`,
    },
  });

  const ts = new Date('2026-03-04T10:00:00.000Z');

  await prisma.ledgerEntry.create({
    data: {
      id: '00000000-0000-0000-0000-000000000001',
      userId,
      walletId,
      type: 'CREDIT',
      amount: 10,
      balance: 10,
      reference: `order_ref_a_${suffix}`,
      createdAt: ts,
    },
  });

  await prisma.ledgerEntry.create({
    data: {
      id: '00000000-0000-0000-0000-000000000002',
      userId,
      walletId,
      type: 'DEBIT',
      amount: 3,
      balance: 7,
      reference: `order_ref_b_${suffix}`,
      createdAt: ts,
    },
  });

  const balance = await ledger.getBalance(userId, walletId);
  assert(balance === 7, `deterministic ordering failed: expected 7 got ${balance}`);

  await prisma.$disconnect();
  await redis.onModuleDestroy();

  console.log('Ledger ordering unit: PASS');
})();
