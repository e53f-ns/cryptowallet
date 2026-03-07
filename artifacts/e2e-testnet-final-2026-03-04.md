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

---

# Re-run after E-7 fix (2026-03-05)

## Fix applied
- `settlement.controller.ts`: webhook settle/release now routed through
  `LedgerService.settle()` / `LedgerService.release()` with `pg_advisory_xact_lock`
  + Serializable isolation (commit 3f5b1aa).

## Test execution

```bash
npx tsx tests/e2e-testnet.test.ts
```

Result: **PASS** (10 passed, 0 failed, 3451ms)

| # | Scenario | Result | Time |
|---|----------|--------|------|
| 1 | Deposit → Payment → Settle (happy path) | ✅ | 196ms |
| 2 | Payment failure → RELEASE | ✅ | 35ms |
| 3 | Rate expiry → no HOLD created | ✅ | 22ms |
| 4 | **Sequential: 100 deposit+payment cycles** | ✅ **700 = 700** | 2623ms |
| 5 | Parallel: 10 users × 10 ops each | ✅ | 272ms |
| 6 | Redis: Rate lock deleted mid-flow | ✅ | 173ms |
| 7 | Idempotency: Double confirm same payment | ✅ | 34ms |
| 8 | Idempotency: Duplicate deposit same txHash | ✅ | 18ms |
| 9 | Guard: Withdrawal > balance rejected | ✅ | 15ms |
| 10 | Reconciliation: 18 wallets, all clean | ✅ | 63ms |

## Conclusion
- **L-6 (ledger drift) is resolved.** Root cause was E-7 (raw Prisma bypass of advisory lock).
- All 10 E2E scenarios pass. No drift detected across 18 wallets.
- 100-cycle sequential test: expected=700, computed=700 (was 668 before fix).
