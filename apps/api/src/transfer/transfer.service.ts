import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { LedgerService } from '../wallet/ledger.service';

@Injectable()
export class TransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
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
    const { recipientId, amount, network } = body;
    if (senderId === recipientId)
      throw new BadRequestException('Нельзя перевести себе');
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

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

    // Debit sender
    await this.ledger.debit({
      userId: senderId,
      walletId: senderWallet.id,
      amount,
      reference: `${reference}:debit`,
    });

    // Credit recipient
    await this.ledger.credit({
      userId: recipientId,
      walletId: recipientWallet.id,
      amount,
      reference: `${reference}:credit`,
    });

    // Transaction records
    const txBase = {
      type: 'PAYMENT_QR' as const,
      status: 'COMPLETED' as const,
      network: network as any,
      amount,
    };
    const [senderTx] = await Promise.all([
      this.prisma.transaction.create({
        data: {
          ...txBase,
          userId: senderId,
          recipient: recipientId,
          metadata: { direction: 'OUT', type: 'P2P' },
        },
      }),
      this.prisma.transaction.create({
        data: {
          ...txBase,
          userId: recipientId,
          recipient: senderId,
          metadata: { direction: 'IN', type: 'P2P' },
        },
      }),
    ]);

    return {
      success: true,
      transactionId: senderTx.id,
      amount,
      network,
    };
  }
}
