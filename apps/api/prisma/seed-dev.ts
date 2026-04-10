import { PrismaClient, LedgerType, Network } from '@prisma/client';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting dev seed...');

  // 1. Dev user (matches dev-login telegramId)
  const devUser = await prisma.user.upsert({
    where: { telegramId: '00000000' },
    update: {
      kycStatus: 'VERIFIED',
      kycLevel: 2,
    },
    create: {
      telegramId: '00000000',
      referralCode: 'DEVUSER00',
      kycStatus: 'VERIFIED',
      kycLevel: 2,
    },
  });
  console.log(`✅ Dev user: ${devUser.id} (KYC level ${devUser.kycLevel}, status ${devUser.kycStatus})`);

  // Ensure UserLimit exists (limits driven by kycLevel=2 → 300000 RUB per-transaction)
  await prisma.userLimit.upsert({
    where: { userId: devUser.id },
    update: {},
    create: {
      userId: devUser.id,
      dailyReset: new Date(),
      monthlyReset: new Date(),
    },
  });
  console.log('✅ UserLimit: KYC level 2 → 300,000 RUB per-transaction, 1,000,000 RUB/day, 10,000,000 RUB/month');

  // 2. Wallets for dev user
  const tronWallet = await prisma.wallet.upsert({
    where: { userId_network: { userId: devUser.id, network: Network.TRON_USDT } },
    update: {},
    create: {
      id: randomUUID(),
      userId: devUser.id,
      network: Network.TRON_USDT,
      address: `Tdev${randomUUID().replace(/-/g, '').substring(0, 30)}`,
    },
  });
  console.log(`✅ TRON_USDT wallet: ${tronWallet.id}`);

  const tonWallet = await prisma.wallet.upsert({
    where: { userId_network: { userId: devUser.id, network: Network.TON } },
    update: {},
    create: {
      id: randomUUID(),
      userId: devUser.id,
      network: Network.TON,
      address: `EQdev${randomUUID().replace(/-/g, '').substring(0, 44)}`,
    },
  });
  console.log(`✅ TON wallet: ${tonWallet.id}`);

  // 3. Credit 1000 USDT to dev user via LedgerEntry (idempotent by reference)
  const creditRef = 'seed:dev-credit-tron-1000-v1';
  const existingCredit = await prisma.ledgerEntry.findUnique({ where: { reference: creditRef } });
  if (!existingCredit) {
    await prisma.ledgerEntry.create({
      data: {
        id: randomUUID(),
        userId: devUser.id,
        walletId: tronWallet.id,
        type: LedgerType.CREDIT,
        amount: 1000,
        balance: 1000,
        reference: creditRef,
        metadata: { note: 'Dev seed initial balance' },
      },
    });
    console.log('✅ Credited 1000 USDT to dev user');
  } else {
    console.log('⏭️  Dev credit already exists, skipping');
  }

  // 4. ExchangeRate: USDT/RUB and TON/RUB
  await prisma.exchangeRate.upsert({
    where: { pair_source: { pair: 'USDT_RUB', source: 'seed' } },
    update: { rate: 90, updatedAt: new Date() },
    create: { pair: 'USDT_RUB', rate: 90, source: 'seed' },
  });
  await prisma.exchangeRate.upsert({
    where: { pair_source: { pair: 'TON_RUB', source: 'seed' } },
    update: { rate: 350, updatedAt: new Date() },
    create: { pair: 'TON_RUB', rate: 350, source: 'seed' },
  });
  console.log('✅ ExchangeRates: USDT_RUB=90, TON_RUB=350');

  // 5. Test Counterparty (user's own telegramId as counterparty)
  await prisma.counterparty.upsert({
    where: { telegramId: '821511093' },
    update: { isActive: true, dailyLimitRub: 500000 },
    create: {
      telegramId: '821511093',
      name: 'Test Counterparty',
      isActive: true,
      dailyLimitRub: 500000,
      balanceUsdt: 10000,
      dailyResetAt: new Date(),
    },
  });
  console.log('✅ Counterparty: 821511093 (test user)');

  console.log('🎉 Dev seed complete!');
}

main()
  .catch((e) => { console.error('❌ Seed error:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
