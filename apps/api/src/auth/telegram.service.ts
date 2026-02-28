import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

@Injectable()
export class TelegramService {
  private readonly botToken = process.env.TELEGRAM_BOT_TOKEN || '';

  /**
   * Validates Telegram Mini App initData
   * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
   */
  validateInitData(initData: string): TelegramUser | null {
    try {
      const params = new URLSearchParams(initData);
      const hash = params.get('hash');
      if (!hash) return null;

      params.delete('hash');

      // Sort params alphabetically
      const dataCheckString = Array.from(params.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');

      // Create HMAC
      const secretKey = crypto
        .createHmac('sha256', 'WebAppData')
        .update(this.botToken)
        .digest();

      const computedHash = crypto
        .createHmac('sha256', secretKey)
        .update(dataCheckString)
        .digest('hex');

      if (computedHash !== hash) {
        // In development, allow bypass
        if (process.env.NODE_ENV === 'development') {
          const userStr = params.get('user');
          if (userStr) return JSON.parse(userStr);
        }
        return null;
      }

      // Check auth_date (not older than 1 hour)
      const authDate = parseInt(params.get('auth_date') || '0');
      if (Date.now() / 1000 - authDate > 3600) return null;

      const userStr = params.get('user');
      if (!userStr) return null;

      return JSON.parse(userStr);
    } catch {
      return null;
    }
  }
}
