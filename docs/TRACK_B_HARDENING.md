# Track B — Engineering Hardening

**Цель:** Сделать систему production-grade без зависимости от фиат-провайдера
**Параллельно с:** Track A (Business — Alex)

---

## 1. Failure Recovery

### 1.1 Fiat callback не пришёл
- Settlement Worker: FIAT_SENT → poll bank status API каждые 30s
- После 5 попыток (2.5 мин) → переход в MANUAL_REVIEW
- Reconciliation подхватывает через 1h → ALERT

### 1.2 Worker crash mid-operation
- Все state transitions через DB transaction (atomic)
- On restart: scan for DEBIT_RESERVED > 60s → resume or reverse
- On restart: scan for PROCESSING > 5m → retry or fail
- BullMQ с persistence (Redis AOF) для очередей

### 1.3 Rate expired at confirm moment
- Atomic check: `GET rate_lock:{id}` внутри confirm transaction
- Если null → 400 EXPIRED, никакой HOLD не создаётся
- Если есть → proceed, rate lock удаляется ПОСЛЕ hold

### 1.4 Insufficient pool
- Pool check ПЕРЕД созданием HOLD (не после)
- Если pool < amount → 400 "Service unavailable", no state change
- Pool balance cached in Redis, updated by monitoring job

## 2. Idempotency & Race Conditions

### 2.1 Confirm replay
- Idempotency-Key → Redis SETNX (TTL = HOLD_TTL + 30s)
- Same key → return existing result, no new HOLD

### 2.2 Two devices, one user
- User lock: `payment_lock:{userId}` → Redis SETNX (TTL 60s)
- Second device → 423 "Another payment in progress"

### 2.3 Webhook duplicates (Sumsub, bank)
- `webhook:{type}:{id}` → Redis SETNX (TTL 24h)
- Duplicate → 200 OK, no processing

### 2.4 Redis lock failure
- If Redis unavailable → reject operation (fail-safe)
- Never proceed without lock confirmation
- Health check: Redis ping before critical operations

## 3. Ledger Integrity Tests

### 3.1 Invariant Tests
```
∀ wallet: SUM(CREDIT.amount) - SUM(DEBIT.amount) = last_entry.balance
∀ HOLD: ∃ matching RELEASE or SETTLE within TTL
∀ transaction: status transitions follow state machine
```

### 3.2 Property-Based Testing
- Random sequence of: deposit, payment, withdrawal, cancel
- After each: verify invariant holds
- Run 1000 random sequences

### 3.3 Stress Test
- 1000 concurrent operations
- Verify: no double-debit, no negative balance, no orphan holds
- Measure: p50/p95/p99 latency

## 4. Security

### 4.1 Vault Integration (Test Mode)
- HashiCorp Vault dev mode
- Store: blockchain private keys, API secrets
- Transit engine for key operations

### 4.2 Secret Rotation
- JWT secret rotation without downtime
- Redis password rotation
- DB password rotation

## 5. Full Testnet E2E

### Scenario
```
1. Create user (Telegram auth)
2. Generate USDT testnet address
3. Send USDT from faucet → address
4. Deposit monitor detects → 19 confirmations → CREDIT
5. QR scan (test QR) → preview → rate lock → confirm
6. HOLD created → settlement (mock but real state machine) → SETTLED
7. Reconciliation: ledger == on-chain, no drift
```
