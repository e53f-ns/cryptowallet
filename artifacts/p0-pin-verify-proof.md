# P0-1 PIN verify proof (payment + withdrawal)

## What changed
- `payment.confirm` now enforces `PinService.verifyPin()`
- `withdrawal.confirm` now enforces `PinService.verifyPin()`
- failed attempts are rate-limited by existing PinService lock policy
- audit logs include traceId + userId for pass/fail

## Unit proof
```bash
cd /Users/e53f/.openclaw/workspace/cryptowallet
npm run pin:unit
```
Expected: `PIN verify unit: PASS`

## API proof (wrong PIN => 401)

### Payment confirm
```bash
curl -i -X POST http://localhost:3000/api/payment/confirm \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Idempotency-Key: p0-pin-test-1" \
  -H "Content-Type: application/json" \
  -d '{"paymentId":"<PAYMENT_ID>","pin":"0000"}'
```
Expected: `401` and message `Неверный PIN`

### Withdrawal confirm
```bash
curl -i -X POST http://localhost:3000/api/withdrawal/confirm \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Idempotency-Key: p0-pin-test-2" \
  -H "Content-Type: application/json" \
  -d '{"withdrawalId":"<WITHDRAWAL_ID>","pin":"0000"}'
```
Expected: `401` and message `Неверный PIN`
