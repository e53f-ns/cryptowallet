/**
 * TelegramBotService — Send notifications via Telegram Bot API
 *
 * Uses TELEGRAM_BOT_TOKEN from environment.
 * Sends messages to users by their telegramId (chat_id).
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const TELEGRAM_API = 'https://api.telegram.org';

@Injectable()
export class TelegramBotService {
  private readonly logger = new Logger(TelegramBotService.name);
  private readonly botToken: string;
  private readonly enabled: boolean;

  constructor(private readonly config: ConfigService) {
    this.botToken = this.config.get<string>('TELEGRAM_BOT_TOKEN', '');
    this.enabled = !!this.botToken && this.botToken !== 'test-bot-token-placeholder';

    if (!this.enabled) {
      this.logger.warn('Telegram Bot notifications disabled (no valid TELEGRAM_BOT_TOKEN)');
    }
  }

  /**
   * Send a text message to a user by their Telegram chat ID
   */
  async sendToUser(telegramId: string, message: string): Promise<boolean> {
    if (!this.enabled) {
      this.logger.debug(`[DRY RUN] Would send to ${telegramId}: ${message}`);
      return false;
    }

    try {
      const res = await fetch(`${TELEGRAM_API}/bot${this.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: telegramId,
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });

      const data = await res.json();

      if (!data.ok) {
        this.logger.warn(`Failed to send message to ${telegramId}: ${JSON.stringify(data)}`);
        return false;
      }

      this.logger.debug(`Message sent to ${telegramId}`);
      return true;
    } catch (err) {
      this.logger.error(`Error sending to ${telegramId}: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * Send deposit notification
   */
  async notifyDeposit(telegramId: string, amount: number, currency: string, txHash: string): Promise<boolean> {
    return this.sendToUser(telegramId, [
      '✅ <b>Пополнение получено</b>',
      `Сумма: <code>${amount} ${currency}</code>`,
      `Tx: <code>${txHash.slice(0, 20)}...</code>`,
    ].join('\n'));
  }

  /**
   * Send KYC status change notification
   */
  async notifyKycStatus(telegramId: string, status: string, reason?: string): Promise<boolean> {
    const statusLabels: Record<string, string> = {
      VERIFIED: '✅ Верификация пройдена',
      REJECTED: '❌ Верификация отклонена',
      PENDING: '⏳ Документы на проверке',
    };

    const lines = [statusLabels[status] || `KYC: ${status}`];
    if (reason) lines.push(`Причина: ${reason}`);

    return this.sendToUser(telegramId, lines.join('\n'));
  }

  /**
   * Send withdrawal status notification
   */
  async notifyWithdrawal(telegramId: string, amount: number, currency: string, status: string): Promise<boolean> {
    const statusLabels: Record<string, string> = {
      COMPLETED: '✅ Вывод выполнен',
      FAILED: '❌ Вывод отклонён',
      PROCESSING: '⏳ Вывод обрабатывается',
    };

    return this.sendToUser(telegramId, [
      `<b>${statusLabels[status] || `Вывод: ${status}`}</b>`,
      `Сумма: <code>${amount} ${currency}</code>`,
    ].join('\n'));
  }
}
