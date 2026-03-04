# P0-3 Webhook security proof

## Closed requirements
1. Signature verification: HMAC-SHA256 via `x-webhook-signature`, secret from env (`PAYOUT_WEBHOOK_SECRET`).
2. Idempotency: dedupe by provider event identity key `webhook:event:<provider>:<eventId>`, TTL 48h (>=24h).
3. Replay protection: timestamp drift must be <= 5 minutes.

## Automated smoke
```bash
cd /Users/e53f/.openclaw/workspace/cryptowallet
npm run webhook:smoke
```
Expected: `Webhook security smoke: PASS`

## Runtime proof via curl

Prepare payload/signature:
```bash
PAYLOAD='{"eventId":"evt-100","timestamp":'"$(date +%s)'',"providerTxId":"ptx-100","status":"COMPLETED","amount":1000}'
SIG=$(printf "%s" "$PAYLOAD" | openssl dgst -sha256 -hmac "$PAYOUT_WEBHOOK_SECRET" -hex | sed 's/^.* //')
```

### 1) Valid webhook -> accepted
```bash
curl -i -X POST http://localhost:3000/api/webhook/bank \
  -H "x-webhook-signature: $SIG" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"
```
Expected: `200` + `{ "status": "ok" }`

### 2) Same webhook again -> ignored
```bash
curl -i -X POST http://localhost:3000/api/webhook/bank \
  -H "x-webhook-signature: $SIG" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"
```
Expected: `200` + `{ "status": "duplicate" }`

### 3) Bad signature -> rejected
```bash
curl -i -X POST http://localhost:3000/api/webhook/bank \
  -H "x-webhook-signature: deadbeef" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"
```
Expected: `401` + `Invalid signature`
