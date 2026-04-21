import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma.service';
import { TronService } from './tron.service';
import { LedgerService } from '../wallet/ledger.service';

@Injectable()
export class DepositWatcherService {
  private readonly logger = new Logger(DepositWatcherService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tron: TronService,
    private readonly ledger: LedgerService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async checkDeposits() {
    if (this.running || !this.tron.isAvailable()) return;
    this.running = true;
    try {
      const watches = await this.prisma.depositWatch.findMany({
        where: { isActive: true, network: 'TRON_USDT' },
        take: 50,
      });
      for (const watch of watches) {
        try {
          await this.checkAddress(watch);
        } catch (err) {
          this.logger.error(
            `Check ${watch.address}: ${(err as Error).message}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async checkAddress(watch: any) {
    const sinceTs = Number(watch.lastBlockNum) || Date.now() - 86400000; // last 24h if never checked
    const transfers = await this.tron.getUsdtTransfers(
      watch.address,
      sinceTs,
    );
    if (!transfers.length) {
      await this.prisma.depositWatch.update({
        where: { id: watch.id },
        data: { lastCheckedAt: new Date() },
      });
      return;
    }
    for (const tx of transfers) {
      const reference = `deposit:${tx.txHash}`;
      const result = await this.ledger.credit({
        userId: watch.userId,
        walletId: watch.walletId,
        amount: tx.amount,
        reference,
        txHash: tx.txHash,
        metadata: {
          from: tx.from,
          blockNumber: tx.blockNumber,
          network: 'TRON_USDT',
        },
      });
      if (!result.isDuplicate) {
        await this.prisma.transaction.create({
          data: {
            userId: watch.userId,
            type: 'DEPOSIT',
            status: 'COMPLETED',
            network: 'TRON_USDT',
            amount: tx.amount,
            txHash: tx.txHash,
            metadata: { from: tx.from, blockNumber: tx.blockNumber },
          },
        });
        this.logger.log(
          `Deposit: ${tx.amount} USDT → ${watch.address} (tx: ${tx.txHash})`,
        );
      }
    }
    const maxTs = Math.max(...transfers.map((t) => t.timestamp));
    await this.prisma.depositWatch.update({
      where: { id: watch.id },
      data: { lastBlockNum: BigInt(maxTs), lastCheckedAt: new Date() },
    });
  }
}
