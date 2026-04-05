import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { Counterparty } from '@prisma/client';

@Injectable()
export class CounterpartyMatchService {
  private readonly logger = new Logger(CounterpartyMatchService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Найти активного контрагента с достаточным дневным лимитом.
   * Сбрасывает usedTodayRub если прошло >24ч.
   */
  async findAvailable(fiatAmount: number): Promise<Counterparty | null> {
    // Сброс дневного лимита у "протухших" записей
    await this.prisma.counterparty.updateMany({
      where: {
        isActive: true,
        dailyResetAt: { lt: new Date(Date.now() - 86_400_000) },
      },
      data: { usedTodayRub: 0, dailyResetAt: new Date() },
    });

    // Prisma не поддерживает фильтр по разности Decimal-полей →
    // используем $queryRaw для "dailyLimitRub - usedTodayRub >= fiatAmount"
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Counterparty"
      WHERE "isActive" = true
        AND ("dailyLimitRub" - "usedTodayRub") >= ${fiatAmount}::numeric
      ORDER BY "usedTodayRub" ASC
      LIMIT 1
    `;

    if (rows.length === 0) return null;
    return this.prisma.counterparty.findUnique({ where: { id: rows[0].id } });
  }

  /**
   * Зафиксировать использование дневного лимита.
   */
  async consumeLimit(counterpartyId: string, fiatAmount: number): Promise<void> {
    await this.prisma.counterparty.update({
      where: { id: counterpartyId },
      data: { usedTodayRub: { increment: fiatAmount } },
    });
    this.logger.log(`[Match] Counterparty ${counterpartyId} consumed ${fiatAmount} RUB`);
  }

  /**
   * Зачислить USDT контрагенту (после подтверждения платежа).
   */
  async creditUsdt(counterpartyId: string, amountUsdt: number): Promise<void> {
    await this.prisma.counterparty.update({
      where: { id: counterpartyId },
      data: { balanceUsdt: { increment: amountUsdt } },
    });
    this.logger.log(`[Match] Counterparty ${counterpartyId} credited ${amountUsdt} USDT`);
  }
}
