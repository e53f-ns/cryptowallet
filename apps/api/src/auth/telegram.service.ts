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
  private readonly botToken = process.env.TELEGRAM_BOT_TOKEN!;

  validateInitData(initData: string): TelegramUser | null {
    const result = this.validateInitDataDetailed(initData);
    return result.ok ? result.user : null;
  }

  /**
   * Validates Telegram Mini App initData
   * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
   */
  validateInitDataDetailed(initData: string):
    | { ok: true; user: TelegramUser; startParam?: string }
    | { ok: false; reason: 'MISSING_HASH' | 'HASH_MISMATCH' | 'AUTH_DATE_EXPIRED' | 'MISSING_USER' | 'PARSE_ERROR' } {
    try {
      const params = new URLSearchParams(initData);
      const hash = params.get('hash');
      if (!hash) return { ok: false, reason: 'MISSING_HASH' };

      params.delete('hash');

      const dataCheckString = Array.from(params.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');

      const secretKey = crypto
        .createHmac('sha256', 'WebAppData')
        .update(this.botToken)
        .digest();

      const computedHash = crypto
        .createHmac('sha256', secretKey)
        .update(dataCheckString)
        .digest('hex');

      if (computedHash !== hash) {
        return { ok: false, reason: 'HASH_MISMATCH' };
      }

      const authDate = parseInt(params.get('auth_date') || '0');
      if (!authDate || Date.now() / 1000 - authDate > 3600) {
        return { ok: false, reason: 'AUTH_DATE_EXPIRED' };
      }

      const userStr = params.get('user');
      if (!userStr) return { ok: false, reason: 'MISSING_USER' };

      const startParam = params.get('start_param') || undefined;
      return { ok: true, user: JSON.parse(userStr), startParam };
    } catch {
      return { ok: false, reason: 'PARSE_ERROR' };
    }
  }
}
