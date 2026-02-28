import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { QrParserService } from './qr-parser.service';
import { v4 as uuid } from 'uuid';

const RATE_LOCK_TTL = 30; // 30 seconds
const SPREAD_PERCENT = 1.5; // 1.5% комиссия

@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly qrParser: QrParserService,
  ) {}

  async parseQr(qrData: string) {
    const parsed = this.qrParser.parse(qrData);
    if (!parsed.isValid) {
      throw new BadRequestException('Невалидный QR-код');
    }
    return parsed;
  }

  async createPreview(userId: string, qrData: string, payNetwork: string) {
    const parsed = this.qrParser.parse(qrData);
    if (!parsed.isValid || !parsed.amount) {
      throw new BadRequestException('Невалидный QR-код или сумма');
    }

    // Получаем курс (TODO: реальный агрегатор)
    const rate = await this.getExchangeRate(payNetwork);
    const fiatAmount = parsed.amount;
    const fee = fiatAmount * (SPREAD_PERCENT / 100);
    const totalFiat = fiatAmount + fee;
    const cryptoAmount = totalFiat / rate;

    // Проверяем баланс
    const wallet = await this.prisma.wallet.findFirst({
      where: { userId, network: payNetwork.toUpperCase() as any },
    });

    if (!wallet || Number(wallet.balance) < cryptoAmount) {
      throw new BadRequestException(
        `Недостаточно средств. Нужно: ${cryptoAmount.toFixed(4)}, есть: ${wallet?.balance || 0}`,
      );
    }

    // Фиксируем курс в Redis
    const previewId = uuid();
    const previewData = {
      userId,
      qrData,
      payNetwork,
      fiatAmount,
      cryptoAmount: Number(cryptoAmount.toFixed(8)),
      rate,
      fee: Number((fee / rate).toFixed(8)),
      totalCrypto: Number(cryptoAmount.toFixed(8)),
      recipient: parsed.recipient,
      currency: parsed.currency,
      createdAt: Date.now(),
    };

    await this.redis.set(
      `preview:${previewId}`,
      JSON.stringify(previewData),
      RATE_LOCK_TTL,
    );

    return {
      previewId,
      fiatAmount: parsed.amount,
      fiatCurrency: parsed.currency || 'RUB',
      cryptoAmount: cryptoAmount.toFixed(4),
      rate: rate.toFixed(2),
      fee: (fee / rate).toFixed(4),
      totalCrypto: cryptoAmount.toFixed(4),
      network: payNetwork,
      recipient: parsed.recipient,
      expiresIn: RATE_LOCK_TTL,
    };
  }

  async confirmPayment(userId: string, previewId: string, pin: string) {
    // Получаем preview из Redis
    const previewStr = await this.redis.get(`preview:${previewId}`);
    if (!previewStr) {
      throw new BadRequestException('Превью истекло. Пересканируйте QR.');
    }

    const preview = JSON.parse(previewStr);
    if (preview.userId !== userId) {
      throw new BadRequestException('Недоступно');
    }

    // TODO: verify PIN via PinService

    // Создаём транзакцию
    const tx = await this.prisma.transaction.create({
      data: {
        userId,
        type: 'PAYMENT_QR',
        status: 'PROCESSING',
        network: preview.payNetwork.toUpperCase(),
        amount: preview.totalCrypto,
        fiatAmount: preview.fiatAmount,
        fiatCurrency: preview.currency || 'RUB',
        exchangeRate: preview.rate,
        fee: preview.fee,
        recipient: preview.recipient,
        qrData: preview.qrData,
      },
    });

    // Списываем баланс
    await this.prisma.wallet.update({
      where: {
        userId_network: {
          userId,
          network: preview.payNetwork.toUpperCase(),
        },
      },
      data: {
        balance: { decrement: preview.totalCrypto },
      },
    });

    // Удаляем preview
    await this.redis.del(`preview:${previewId}`);

    // TODO: отправить фиат получателю через платёжный шлюз
    // TODO: обновить статус на COMPLETED после подтверждения

    // Пока сразу ставим COMPLETED (для MVP)
    await this.prisma.transaction.update({
      where: { id: tx.id },
      data: { status: 'COMPLETED' },
    });

    return {
      transactionId: tx.id,
      status: 'COMPLETED',
      amount: preview.totalCrypto,
      fiatAmount: preview.fiatAmount,
      recipient: preview.recipient,
    };
  }

  async getPaymentStatus(userId: string, txId: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { id: txId, userId },
    });

    if (!tx) throw new NotFoundException('Транзакция не найдена');

    return {
      id: tx.id,
      status: tx.status,
      txHash: tx.txHash,
      completedAt: tx.status === 'COMPLETED' ? tx.updatedAt : null,
    };
  }

  private async getExchangeRate(network: string): Promise<number> {
    // TODO: агрегация с Binance + OKX + Bybit
    // Пока mock
    const rates: Record<string, number> = {
      TRON_USDT: 90.04,
      TON: 398.5,
    };
    return rates[network.toUpperCase()] || 90.0;
  }
}
