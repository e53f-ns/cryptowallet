import {
  Injectable,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { LedgerService } from '../wallet/ledger.service';
import { PinService } from '../auth/pin.service';

const IDEMPOTENCY_TTL = 15; // seconds — short window to allow retry after crash

@Injectable()
export class TransferService {
  private readonly logger = new Logger(TransferService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ledger: LedgerService,
    private readonly pinService: PinService,
  ) {}

  async preview(
    senderId: string,
    body: { recipientTelegramId: string; amount: number; network: string },
  ) {
    const { recipientTelegramId, amount, network } = body;
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    const recipient = await this.prisma.user.findUnique({
      where: { telegramId: recipientTelegramId },
    });
    if (!recipient) throw new NotFoundException('Получатель не найден');
    if (recipient.id === senderId)
      throw new BadRequestException('Нельзя перевести себе');

    const senderWallet = await this.prisma.wallet.findUnique({
      where: {
        userId_network: { userId: senderId, network: network as any },
      },
    });
    if (!senderWallet) throw new BadRequestException('Кошелёк не найден');

    const balance = await this.ledger.getBalance(senderId, senderWallet.id);
    if (balance < amount)
      throw new BadRequestException('Недостаточно средств');

    return {
      recipientId: recipient.id,
      recipientTelegramId,
      amount,
      network,
      fee: 0,
      total: amount,
      senderBalance: balance,
    };
  }

  async execute(
    senderId: string,
    body: {
      recipientId: string;
      amount: number;
      network: string;
      pin: string;
    },
    idempotencyKey: string,
  ) {
    const { recipientId, amount, network, pin } = body;
    if (senderId === recipientId)
      throw new BadRequestException('Нельзя перевести себе');
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    // Idempotency check
    const idemSet = await this.redis.setnx(`idem:transfer:${idempotencyKey}`, senderId, IDEMPOTENCY_TTL);
    if (!idemSet) {
      throw new BadRequestException('Запрос уже обрабатывается');
    }

    // Verify PIN
    let pinCheck;
    try {
      pinCheck = await this.pinService.verifyPin(senderId, pin);
    } catch (e: any) {
      this.logger.warn(`[user:${senderId}] transfer execute rejected: PIN service error/lock: ${e?.message || 'unknown'}`);
      await this.redis.del(`idem:transfer:${idempotencyKey}`);
      throw e;
    }

    if (!pinCheck.valid) {
      this.logger.warn(`[user:${senderId}] transfer execute rejected: invalid PIN, attemptsLeft=${pinCheck.attemptsLeft}`);
      await this.redis.del(`idem:transfer:${idempotencyKey}`);
      throw new UnauthorizedException('Неверный PIN');
    }

    this.logger.log(`[user:${senderId}] transfer execute PIN verified`);

    const senderWallet = await this.prisma.wallet.findUnique({
      where: {
        userId_network: { userId: senderId, network: network as any },
      },
    });
    const recipientWallet = await this.prisma.wallet.findUnique({
      where: {
        userId_network: { userId: recipientId, network: network as any },
      },
    });
    if (!senderWallet || !recipientWallet)
      throw new NotFoundException('Кошелёк не найден');

    const reference = `p2p:${idempotencyKey}`;
    const senderLockKey = `${senderId}:${senderWallet.id}`;
    const recipientLockKey = `${recipientId}:${recipientWallet.id}`;

    // Atomic debit + credit + transaction records in single Prisma transaction
    const [senderTx] = await this.prisma.$transaction(async (tx) => {
      // Lock both wallets to prevent concurrent balance races
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(('x' || md5(${senderLockKey}))::bit(64)::bigint)`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(('x' || md5(${recipientLockKey}))::bit(64)::bigint)`;

      // Debit sender
      const senderLastEntry = await tx.ledgerEntry.findFirst({
        where: { userId: senderId, walletId: senderWallet.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { balance: true },
      });
      const senderBalance = senderLastEntry ? Number(senderLastEntry.balance) : 0;
      if (senderBalance < amount) {
        throw new BadRequestException(
          `Insufficient balance. Have: ${senderBalance.toFixed(4)}, need: ${amount}`,
        );
      }
      const newSenderBalance = senderBalance - amount;
      await tx.ledgerEntry.create({
        data: {
          userId: senderId,
          walletId: senderWallet.id,
          type: 'DEBIT',
          amount: amount,
          balance: newSenderBalance,
          reference: `${reference}:debit`,
          metadata: { type: 'P2P_TRANSFER', direction: 'OUT' },
        },
      });

      // Credit recipient
      const recipientLastEntry = await tx.ledgerEntry.findFirst({
        where: { userId: recipientId, walletId: recipientWallet.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { balance: true },
      });
      const recipientBalance = recipientLastEntry ? Number(recipientLastEntry.balance) : 0;
      const newRecipientBalance = recipientBalance + amount;
      await tx.ledgerEntry.create({
        data: {
          userId: recipientId,
          walletId: recipientWallet.id,
          type: 'CREDIT',
          amount: amount,
          balance: newRecipientBalance,
          reference: `${reference}:credit`,
          metadata: { type: 'P2P_TRANSFER', direction: 'IN' },
        },
      });

      // Transaction records
      const txBase = {
        type: 'PAYMENT_QR' as const,
        status: 'COMPLETED' as const,
        network: network as any,
        amount,
      };
      const senderTx = await tx.transaction.create({
        data: {
          ...txBase,
          userId: senderId,
          recipient: recipientId,
          metadata: { direction: 'OUT', type: 'P2P' },
        },
      });
      const recipientTx = await tx.transaction.create({
        data: {
          ...txBase,
          userId: recipientId,
          recipient: senderId,
          metadata: { direction: 'IN', type: 'P2P' },
        },
      });

      return [senderTx, recipientTx];
    });

    // Invalidate balance caches
    await this.ledger['invalidateBalanceCache'](senderId, senderWallet.id);
    await this.ledger['invalidateBalanceCache'](recipientId, recipientWallet.id);

    return {
      success: true,
      transactionId: senderTx.id,
      amount,
      network,
    };
  }
}
