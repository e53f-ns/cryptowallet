import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { LedgerService } from './ledger.service';
import { VaultService } from '../vault/vault.service';
import { TronService } from '../blockchain/tron.service';
import { RateService } from '../payment/rate.service';

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly vault: VaultService,
    private readonly tron: TronService,
    private readonly rateService: RateService,
  ) {}

  async getBalance(userId: string) {
    const wallets = await this.prisma.wallet.findMany({
      where: { userId },
    });

    // Fetch real P2P rates from Bybit
    const [usdtRate, tonRate] = await Promise.all([
      this.rateService.getLockedRate('TRON_USDT').catch(() => ({ rawRate: 76.5 })),
      this.rateService.getLockedRate('TON').catch(() => ({ rawRate: 400.0 })),
    ]);
    const rates: Record<string, number> = {
      TRON_USDT: usdtRate.rawRate,
      TON: tonRate.rawRate,
    };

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

    let vaultOk = false;
    if (this.vault.isAvailable()) {
      try {
        const vaultNetwork = networkEnum === 'TRON_USDT' ? 'TRON' : 'TON';
        const generated = await this.vault.generateKey(userId, vaultNetwork as 'TRON' | 'TON');
        address = generated.address;
        keyName = generated.keyName;
        vaultOk = true;
        this.logger.log(`Generated Vault-backed ${networkEnum} address for user ${userId}: ${address}`);
      } catch (err: any) {
        this.logger.warn(`Vault key generation failed: ${err.message}. Falling back to dev mode.`);
      }
    }
    if (!vaultOk) {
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

  async registerSelfCustodyAddress(userId: string, network: string, address: string) {
    const networkEnum = network.toUpperCase() as any;
    const existing = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId, network: networkEnum } },
    });
    if (existing) {
      throw new Error('Wallet already exists for this network');
    }
    const wallet = await this.prisma.wallet.create({
      data: {
        userId,
        network: networkEnum,
        address,
        custody: 'SELF_CUSTODY' as any,
        metadata: { mode: 'self-custody' },
      },
    });
    await this.prisma.depositWatch.upsert({
      where: { network_address: { network: networkEnum, address } },
      create: {
        userId, walletId: wallet.id, address, network: networkEnum,
        isActive: true, lastBlockNum: BigInt(0), lastCheckedAt: new Date(),
      },
      update: {},
    }).catch(err => {
      this.logger.warn(`DepositWatch upsert failed: ${err.message}`);
    });
    return { network: networkEnum, address, custody: 'SELF_CUSTODY' };
  }

  async notifySelfCustodyTx(userId: string, dto: { txHash: string; network: string; amount: string; recipient?: string }) {
    const networkEnum = dto.network.toUpperCase() as any;
    const existing = await this.prisma.transaction.findUnique({
      where: { txHash: dto.txHash },
    });
    if (existing) return existing;
    return this.prisma.transaction.create({
      data: {
        userId, type: 'WITHDRAWAL' as any, status: 'PENDING' as any,
        network: networkEnum, amount: parseFloat(dto.amount),
        txHash: dto.txHash, recipient: dto.recipient,
        metadata: { source: 'self-custody-notify', trusted: false },
      },
    });
  }

  async buildUnsignedTx(userId: string, dto: { network: string; to: string; amount: number }) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId, network: dto.network as any } },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');
    if ((wallet as any).custody !== 'SELF_CUSTODY') {
      throw new Error('build-tx is only for self-custody wallets');
    }
    return this.tron.buildUsdtTransfer(wallet.address, dto.to, dto.amount);
  }

  async relaySignedTx(userId: string, dto: { signedTx: any; paymentId: string }) {
    const rawData = dto.signedTx.raw_data || dto.signedTx.rawData;
    if (!rawData) throw new Error('Invalid signed transaction format');
    const wallet = await this.prisma.wallet.findFirst({
      where: { userId, custody: 'SELF_CUSTODY' as any },
    });
    if (!wallet) throw new NotFoundException('Self-custody wallet not found');

    // Verify tx sender matches registered wallet address
    const ownerAddress = rawData.contract?.[0]?.parameter?.value?.owner_address;
    if (!ownerAddress) throw new Error('Cannot extract sender from transaction');
    const senderBase58 = this.tron.hexToBase58(ownerAddress);
    if (senderBase58 !== wallet.address) {
      this.logger.warn(`Relay rejected: sender ${senderBase58} != wallet ${wallet.address} for user ${userId}`);
      throw new Error('Transaction sender does not match registered wallet');
    }

    const result = await this.tron.broadcastTransaction(dto.signedTx);
    if (!result.success) throw new Error('Broadcast failed');
    this.logger.log(`Relayed SC tx ${result.txHash} for user ${userId}`);
    return { txHash: result.txHash, success: true };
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
