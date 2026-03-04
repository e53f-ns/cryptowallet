import * as crypto from 'crypto';
import { TelegramService } from '../apps/api/src/auth/telegram.service';

type TgUser = {
  id: number;
  first_name: string;
  username?: string;
  language_code?: string;
};

function buildInitData(botToken: string, authDate: number, user: TgUser) {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('query_id', 'AAH_test_query_123');
  params.set('user', JSON.stringify(user));

  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const hash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  params.set('hash', hash);
  return params.toString();
}

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

(async function run() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN || '123456:TEST_BOT_TOKEN';
  process.env.TELEGRAM_BOT_TOKEN = botToken;

  const service = new TelegramService();
  const user: TgUser = {
    id: 777000,
    first_name: 'Hub',
    username: 'hub_bot',
    language_code: 'ru',
  };

  // 1) Positive case
  const valid = buildInitData(botToken, Math.floor(Date.now() / 1000), user);
  const ok = service.validateInitDataDetailed(valid);
  assert(ok.ok, 'positive case must be accepted');
  console.log('✅ valid initData accepted');

  // 2) Negative case: hash tamper
  const tampered = valid.replace(/hash=[0-9a-f]+/, 'hash=deadbeef');
  const badHash = service.validateInitDataDetailed(tampered);
  assert(!badHash.ok && badHash.reason === 'HASH_MISMATCH', 'tampered hash must fail with HASH_MISMATCH');
  console.log('✅ tampered hash rejected (HASH_MISMATCH)');

  // 3) Negative case: stale auth_date
  const stale = buildInitData(botToken, Math.floor(Date.now() / 1000) - 7200, user);
  const staleRes = service.validateInitDataDetailed(stale);
  assert(!staleRes.ok && staleRes.reason === 'AUTH_DATE_EXPIRED', 'stale auth_date must fail with AUTH_DATE_EXPIRED');
  console.log('✅ stale auth_date rejected (AUTH_DATE_EXPIRED)');

  console.log('\nTG initData smoke: PASS');
})();
