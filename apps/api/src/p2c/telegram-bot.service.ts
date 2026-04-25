import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

const TG_BASE = `https://api.telegram.org/bot`;

@Injectable()
export class TelegramBotService implements OnModuleInit {
  private readonly logger = new Logger(TelegramBotService.name);
  private readonly token = process.env.TELEGRAM_BOT_TOKEN || '';

  async onModuleInit() {
    if (!this.token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN not set — Telegram bot disabled');
      return;
    }
    const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL;
    if (webhookUrl) {
      await this.setWebhook(webhookUrl);
    }
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    if (!this.token) return;
    try {
      const res = await fetch(`${TG_BASE}${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
      });
      if (!res.ok) {
        this.logger.error(`[TG] sendMessage failed ${chatId}: ${await res.text()}`);
      }
    } catch (err: any) {
      this.logger.error(`[TG] sendMessage error: ${err.message}`);
    }
  }

  async setWebhook(url: string): Promise<void> {
    if (!this.token) return;
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
    try {
      const res = await fetch(`${TG_BASE}${this.token}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          secret_token: secret || undefined,
          allowed_updates: ['message'],
        }),
      });
      const data = await res.json();
      this.logger.log(`[TG] Webhook set → ${url}: ${JSON.stringify(data)}`);
    } catch (err: any) {
      this.logger.error(`[TG] setWebhook error: ${err.message}`);
    }
  }
}
