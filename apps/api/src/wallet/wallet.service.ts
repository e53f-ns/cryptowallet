import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { LedgerService } from './ledger.service';
import { VaultService } from '../vault/vault.service';

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly vault: VaultService,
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

  /**
   * Get or create deposit address.
   *
   * Address lifecycle:
   * 1. Check if wallet+address already exists for this user+network
   * 2. If exists → return it (persistent, never regenerated)
   * 3. If not → generate via Vault (key never leaves Vault boundary)
   * 4. Store address + Vault key reference in DB
   * 5. Create DepositWatch for monitoring
   *
   * Guarantees:
   * - One address per user per network (unique constraint)
   * - Address is persistent (never changes across logins)
   * - Private key stored ONLY in Vault (DB has keyName reference only)
   * - No race condition: uses Prisma upsert with unique constraint
   */
  async getDepositAddress(userId: string, network: string) {
    const networkEnum = network.toUpperCase() as any;

    // Check existing (fast path)
    let wallet = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId, network: networkEnum } },
    });

    if (wallet) {
      return this.formatDepositResponse(wallet);
    }

    // Generate new address
    let address: string;
    let keyName: string | null = null;

    if (this.vault.isAvailable()) {
      // Production: Generate via Vault Transit
      const vaultNetwork = networkEnum === 'TRON_USDT' ? 'TRON' : 'TON';
      const generated = await this.vault.generateKey(userId, vaultNetwork as 'TRON' | 'TON');
      address = generated.address;
      keyName = generated.keyName;
      this.logger.log(`Generated Vault-backed ${networkEnum} address for user ${userId}: ${address}`);
    } else {
      if ((process.env.NODE_ENV || 'development') === 'production') {
        throw new Error('Vault unavailable: address generation is forbidden in production');
      }

      // Dev/test fallback only
      const crypto = require('crypto');
      const seed = crypto.createHash('sha256')
        .update(`${userId}:${networkEnum}:${process.env.JWT_SECRET || 'dev'}`)
        .digest('hex');

      if (networkEnum === 'TRON_USDT') {
        address = `T${seed.slice(0, 33)}`;
      } else {
        address = `EQ${Buffer.from(seed, 'hex').toString('base64url').slice(0, 46)}`;
      }
      this.logger.warn(`Generated dev address (no Vault) for user ${userId}: ${address}`);
    }

    // Upsert wallet (race-condition safe via unique constraint)
    try {
      wallet = await this.prisma.wallet.upsert({
        where: { userId_network: { userId, network: networkEnum } },
        create: {
          userId,
          network: networkEnum,
          address,
          // prisma types in this workspace may lag schema; metadata exists in DB
          metadata: keyName ? { vaultKeyName: keyName, vaultMode: 'transit' } : { mode: 'dev-fallback' },
        } as any,
        update: {}, // If exists, don't change anything
      });
    } catch (err: any) {
      // Concurrent creation: re-read
      wallet = await this.prisma.wallet.findUnique({
        where: { userId_network: { userId, network: networkEnum } },
      });
      if (!wallet) throw err;
    }

    // Create DepositWatch for monitoring
    await this.prisma.depositWatch.upsert({
      where: { network_address: { network: networkEnum, address: wallet.address } },
      create: {
        userId,
        walletId: wallet.id,
        address: wallet.address,
        network: networkEnum,
        isActive: true,
        lastBlockNum: BigInt(0),
        lastCheckedAt: new Date(),
      },
      update: {},
    }).catch(err => {
      this.logger.warn(`DepositWatch upsert failed (non-critical): ${err.message}`);
    });

    return this.formatDepositResponse(wallet);
  }

  /**
   * Ensure wallets exist for a new user (called during registration).
   * Creates both TRON_USDT and TON wallets upfront.
   */
  async initializeWallets(userId: string) {
    const networks = ['TRON_USDT', 'TON'];
    for (const network of networks) {
      await this.getDepositAddress(userId, network);
    }
    this.logger.log(`Initialized wallets for user ${userId}: ${networks.join(', ')}`);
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

  private formatDepositResponse(wallet: any) {
    const network = wallet.network;
    return {
      network,
      address: wallet.address,
      minAmount: network === 'TRON_USDT' ? '10' : '1',
      warning:
        network === 'TRON_USDT'
          ? 'Отправляйте только USDT по сети TRC-20!'
          : 'Отправляйте только TON!',
    };
  }
}
