import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { LedgerService } from './ledger.service';

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  async getBalance(userId: string) {
    const wallets = await this.prisma.wallet.findMany({
      where: { userId },
    });

    // TODO: fetch real-time exchange rates
    const rates: Record<string, number> = { TRON_USDT: 90.0, TON: 400.0 };

    const walletsWithBalance = await Promise.all(
      wallets.map(async (w) => {
        const balance = await this.ledger.getBalance(userId, w.id);
        return {
          network: w.network,
          balance: balance.toFixed(4),
          fiatEquivalent: (balance * (rates[w.network] || 0)).toFixed(2),
          fiatCurrency: 'RUB',
        };
      }),
    );

    const totalFiat = walletsWithBalance.reduce(
      (sum, w) => sum + parseFloat(w.fiatEquivalent),
      0,
    );

    return {
      wallets: walletsWithBalance,
      totalFiatEquivalent: totalFiat.toFixed(2),
    };
  }

  async getDepositAddress(userId: string, network: string) {
    const networkEnum = network.toUpperCase() as any;

    let wallet = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId, network: networkEnum } },
    });

    if (!wallet) {
      // TODO: generate real blockchain address
      const address =
        networkEnum === 'TRON_USDT'
          ? `T${this.generateMockAddress(33)}`
          : `EQ${this.generateMockAddress(46)}`;

      wallet = await this.prisma.wallet.create({
        data: {
          userId,
          network: networkEnum,
          address,
        },
      });
    }

    return {
      network: wallet.network,
      address: wallet.address,
      minAmount: networkEnum === 'TRON_USDT' ? '10' : '1',
      warning:
        networkEnum === 'TRON_USDT'
          ? 'Отправляйте только USDT по сети TRC-20!'
          : 'Отправляйте только TON!',
    };
  }

  async getTransactions(
    userId: string,
    opts: { limit: number; offset: number; type?: string },
  ) {
    const where: any = { userId };
    if (opts.type) where.type = opts.type;

    const [transactions, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: opts.limit,
        skip: opts.offset,
      }),
      this.prisma.transaction.count({ where }),
    ]);

    return {
      transactions: transactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        status: tx.status,
        network: tx.network,
        amount: tx.amount.toString(),
        fiatAmount: tx.fiatAmount?.toString(),
        fiatCurrency: tx.fiatCurrency,
        exchangeRate: tx.exchangeRate?.toString(),
        fee: tx.fee?.toString(),
        recipient: tx.recipient,
        txHash: tx.txHash,
        createdAt: tx.createdAt,
      })),
      total,
      hasMore: opts.offset + opts.limit < total,
    };
  }

  async getTransaction(userId: string, txId: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { id: txId, userId },
    });

    if (!tx) throw new NotFoundException('Транзакция не найдена');

    return {
      id: tx.id,
      type: tx.type,
      status: tx.status,
      network: tx.network,
      amount: tx.amount.toString(),
      fiatAmount: tx.fiatAmount?.toString(),
      fiatCurrency: tx.fiatCurrency,
      exchangeRate: tx.exchangeRate?.toString(),
      fee: tx.fee?.toString(),
      txHash: tx.txHash,
      recipient: tx.recipient,
      qrData: tx.qrData,
      metadata: tx.metadata,
      createdAt: tx.createdAt,
      updatedAt: tx.updatedAt,
    };
  }

  private generateMockAddress(length: number): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from({ length }, () =>
      chars.charAt(Math.floor(Math.random() * chars.length)),
    ).join('');
  }
}
