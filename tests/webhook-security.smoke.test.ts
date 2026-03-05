import * as crypto from 'crypto';
import Redis from 'ioredis';
import { getPayoutProvider } from '../apps/api/src/settlement/settlement-adapter';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

(async function run() {
  process.env.PAYOUT_PROVIDER = 'stub';
  process.env.PAYOUT_WEBHOOK_SECRET = process.env.PAYOUT_WEBHOOK_SECRET || 'whsec_test_123';

  const provider = getPayoutProvider();
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL environment variable is required');
  const redis = new Redis(process.env.REDIS_URL);

  const payload = {
    eventId: 'evt_smoke_1',
    timestamp: Math.floor(Date.now() / 1000),
    providerTxId: 'ptx_smoke_1',
    status: 'COMPLETED',
    amount: 100,
  };

  const raw = JSON.stringify(payload);
  const validSig = crypto.createHmac('sha256', process.env.PAYOUT_WEBHOOK_SECRET!).update(raw).digest('hex');

  // 1) valid signature accepted
  const ok = provider.verifySignature({ 'x-webhook-signature': validSig }, raw);
  assert(ok, 'valid signature must pass');

  // 2) invalid signature rejected
  const bad = provider.verifySignature({ 'x-webhook-signature': 'deadbeef' }, raw);
  assert(!bad, 'invalid signature must fail');

  // 3) dedupe key by eventId behaves as expected
  const dedupeKey = `webhook:event:${provider.name}:${payload.eventId}`;
  await redis.del(dedupeKey);
  const first = await redis.set(dedupeKey, '1', 'EX', 172800, 'NX');
  const second = await redis.set(dedupeKey, '1', 'EX', 172800, 'NX');
  const ttl = await redis.ttl(dedupeKey);

  assert(!!first, 'first event insert must succeed');
  assert(!second, 'duplicate event insert must be ignored');
  assert(ttl >= 86400, 'dedupe ttl must be >= 24h');

  await redis.quit();
  console.log('Webhook security smoke: PASS');
})();
