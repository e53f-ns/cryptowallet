# E2E testnet final run (Telegram auth path)

Date: 2026-03-04

## Telegram auth proof (real endpoint)
Request: `POST /api/auth/telegram` with valid signed `initData`

- HTTP status: `200 OK`
- TraceId (response header `x-trace-id`): `f0ac2975-cf66-4f65-8135-38012d989fb7`
- Result: access/refresh tokens issued

## Test execution

### 1) tg initData smoke
Command:
```bash
npx tsx tests/tg-initdata-smoke.test.ts
```
Result: PASS

### 2) e2e testnet suite
Command:
```bash
npx tsx tests/e2e-testnet.test.ts
```
Result: **FAILED** (7 passed, 3 failed)

Failed cases:
1. `E2E: Payment failure → RELEASE: After HOLD`
2. `Sequential: 100 deposit+payment cycles: Expected 700, got 668`
3. `Reconciliation: ... drift ... stored=50 computed=30`

## Conclusion
- Telegram auth path works and traceId is emitted.
- Final e2e stability is **not green yet**.
- Closed beta launch should be postponed until failing e2e cases are fixed.
