/**
 * BalanceCheckerService — Cron job to check on-chain balances
 *
 * Every 2 minutes: checks TRC-20 USDT and TON balances
 * for all active deposit watches. On new incoming transactions,
 * creates ledger entries and sends Telegram notifications.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from './ledger.service';
import { TelegramBotService } from '../notification/telegram-bot.service';
import { NotificationService } from '../notification/notification.service';

// TronGrid / TON Center config
const TRON_NETWORKS = {
  mainnet: { api: 'https://api.trongrid.io', usdtContract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' },
  testnet: { api: 'https://nile.trongrid.io', usdtContract: 'TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj' },
};
const TON_NETWORKS = {
  mainnet: { api: 'https://toncenter.com/api/v2' },
  testnet: { api: 'https://testnet.toncenter.com/api/v2' },
};

@Injectable()
export class BalanceCheckerService {
  private readonly logger = new Logger(BalanceCheckerService.name);
  private readonly tronNet: typeof TRON_NETWORKS.mainnet;
  private readonly tonNet: typeof TON_NETWORKS.mainnet;
  private readonly tronApiKey: string;
  private readonly tonApiKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ledger: LedgerService,
    private readonly telegramBot: TelegramBotService,
    private readonly notifications: NotificationService,
    private readonly config: ConfigService,
  ) {
    const tronEnv = (this.config.get<string>('TRON_NETWORK') || 'testnet') as 'mainnet' | 'testnet';
    const tonEnv = (this.config.get<string>('TON_NETWORK') || 'testnet') as 'mainnet' | 'testnet';
    this.tronNet = TRON_NETWORKS[tronEnv];
    this.tonNet = TON_NETWORKS[tonEnv];
    this.tronApiKey = this.config.get<string>('TRON_API_KEY', '');
    this.tonApiKey = this.config.get<string>('TON_API_KEY', '');
  }

  /**
   * Check balances every 2 minutes
   */
  @Cron('*/2 * * * *', { name: 'balance-checker' })
  async checkBalances() {
    this.logger.debug('Balance check started');

    const watches = await this.prisma.depositWatch.findMany({
      where: { isActive: true },
    });

    for (const watch of watches) {
      try {
        if (watch.network === 'TRON_USDT') {
          await this.checkTronDeposits(watch);
        } else if (watch.network === 'TON') {
          await this.checkTonDeposits(watch);
        }
      } catch (err) {
        this.logger.error(`Balance check failed for ${watch.address} (${watch.network}): ${(err as Error).message}`);
      }
    }

    this.logger.debug(`Balance check completed for ${watches.length} addresses`);
  }

  // ==================== TRON ====================

  private async checkTronDeposits(watch: {
    id: string; userId: string; walletId: string; address: string; lastCheckedAt: Date;
  }) {
    const minTimestamp = watch.lastCheckedAt.getTime();
    const transfers = await this.fetchTronUsdtTransfers(watch.address, minTimestamp);

    for (const tx of transfers) {
      await this.processTronDeposit(watch, tx);
    }

    await this.prisma.depositWatch.update({
      where: { id: watch.id },
      data: { lastCheckedAt: new Date() },
    });
  }

  private async fetchTronUsdtTransfers(address: string, minTimestamp: number) {
    const params = new URLSearchParams({
      only_to: 'true',
      only_confirmed: 'true',
      limit: '50',
      contract_address: this.tronNet.usdtContract,
      min_timestamp: minTimestamp.toString(),
    });

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.tronApiKey) headers['TRON-PRO-API-KEY'] = this.tronApiKey;

    const res = await fetch(`${this.tronNet.api}/v1/accounts/${address}/transactions/trc20?${params}`, { headers });
    const data = await res.json();

    if (!data.data || !Array.isArray(data.data)) return [];

    return data.data
      .filter((tx: any) => tx.to === address)
      .map((tx: any) => ({
        txHash: tx.transaction_id,
        from: tx.from,
        amount: parseInt(tx.value) / 1e6,
        timestamp: tx.block_timestamp || 0,
      }));
  }

  private async processTronDeposit(
    watch: { id: string; userId: string; walletId: string; address: string },
    tx: { txHash: string; from: string; amount: number },
  ) {
    const reference = `deposit:tron:${tx.txHash}`;

    // Idempotency check
    const existing = await this.prisma.ledgerEntry.findFirst({ where: { reference } });
    if (existing) return;

    this.logger.log(`New TRON deposit: ${tx.amount} USDT → ${watch.address} (${tx.txHash})`);

    // Credit balance
    await this.ledger.credit({
      userId: watch.userId,
      walletId: watch.walletId,
      amount: tx.amount,
      reference,
      txHash: tx.txHash,
      metadata: { subtype: 'DEPOSIT', from: tx.from, network: 'TRON_USDT' },
    });

    // Create transaction record
    await this.prisma.transaction.create({
      data: {
        userId: watch.userId,
        type: 'DEPOSIT',
        status: 'COMPLETED',
        network: 'TRON_USDT',
        amount: tx.amount,
        txHash: tx.txHash,
        confirmations: 19,
        metadata: { from: tx.from },
      },
    }).catch(() => {}); // Ignore duplicate txHash

    // Send notification
    await this.notifyDeposit(watch.userId, tx.amount, 'USDT', tx.txHash);
  }

  // ==================== TON ====================

  private async checkTonDeposits(watch: {
    id: string; userId: string; walletId: string; address: string; lastBlockNum: bigint;
  }) {
    const txns = await this.fetchTonTransactions(watch.address);
    const afterLt = watch.lastBlockNum.toString();

    const newTxns = txns.filter((tx: any) => BigInt(tx.lt) > BigInt(afterLt || '0'));

    for (const tx of newTxns) {
      await this.processTonDeposit(watch, tx);
    }

    if (newTxns.length > 0) {
      const maxLt = newTxns.reduce((max: string, d: any) => BigInt(d.lt) > BigInt(max) ? d.lt : max, afterLt);
      await this.prisma.depositWatch.update({
        where: { id: watch.id },
        data: { lastBlockNum: BigInt(maxLt), lastCheckedAt: new Date() },
      });
    } else {
      await this.prisma.depositWatch.update({
        where: { id: watch.id },
        data: { lastCheckedAt: new Date() },
      });
    }
  }

  private async fetchTonTransactions(address: string) {
    const headers: Record<string, string> = {};
    if (this.tonApiKey) headers['X-API-Key'] = this.tonApiKey;

    const res = await fetch(`${this.tonNet.api}/getTransactions?address=${address}&limit=50&archival=true`, { headers });
    const data = await res.json();

    if (!data.ok || !data.result) return [];

    return data.result
      .filter((tx: any) => tx.in_msg && parseInt(tx.in_msg.value || '0') > 0)
      .map((tx: any) => ({
        txHash: tx.transaction_id?.hash || `${tx.transaction_id?.lt}`,
        from: tx.in_msg?.source || '',
        amount: parseInt(tx.in_msg?.value || '0') / 1e9,
        lt: tx.transaction_id?.lt || '',
      }));
  }

  private async processTonDeposit(
    watch: { id: string; userId: string; walletId: string; address: string },
    tx: { txHash: string; from: string; amount: number; lt: string },
  ) {
    const reference = `deposit:ton:${tx.lt}`;

    const existing = await this.prisma.ledgerEntry.findFirst({ where: { reference } });
    if (existing) return;

    this.logger.log(`New TON deposit: ${tx.amount} TON → ${watch.address} (lt: ${tx.lt})`);

    await this.ledger.credit({
      userId: watch.userId,
      walletId: watch.walletId,
      amount: tx.amount,
      reference,
      txHash: tx.txHash,
      metadata: { subtype: 'DEPOSIT', from: tx.from, network: 'TON' },
    });

    await this.prisma.transaction.create({
      data: {
        userId: watch.userId,
        type: 'DEPOSIT',
        status: 'COMPLETED',
        network: 'TON',
        amount: tx.amount,
        txHash: tx.txHash,
        confirmations: 1,
        metadata: { from: tx.from },
      },
    }).catch(() => {});

    await this.notifyDeposit(watch.userId, tx.amount, 'TON', tx.txHash);
  }

  // ==================== NOTIFICATIONS ====================

  private async notifyDeposit(userId: string, amount: number, currency: string, txHash: string) {
    // Save in-app notification
    await this.notifications.create({
      userId,
      type: 'DEPOSIT',
      title: 'Пополнение получено',
      body: `Получено ${amount} ${currency}`,
      entityId: txHash,
    });

    // Send Telegram push
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { telegramId: true },
    });

    if (user?.telegramId) {
      await this.telegramBot.sendToUser(
        user.telegramId,
        `✅ Пополнение: +${amount} ${currency}\nTx: ${txHash.slice(0, 16)}...`,
      );
    }
  }
}
