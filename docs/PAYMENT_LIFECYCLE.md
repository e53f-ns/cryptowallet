# Payment Lifecycle — Sprint 3
**Авторы:** Max (Dev) + Dmitry (PM) + Kate (QA) | **Дата:** 2026-02-28

---

## 1. Решение: P2C модель — Prefunded Fiat Pool

### Выбор: **Вариант A — Prefunded Pool**

Рублёвый пул на счёте банка-партнёра. Платим из пула мгновенно, ребалансируем асинхронно.

| Параметр | Значение |
|----------|----------|
| Модель | Prefunded fiat pool |
| SLA оплаты | <5 сек (happy path) |
| Контрагент фиат | Банк-партнёр (СБП/карты) |
| Ребаланс | Ежедневно или по порогу (пул < 30% от номинала) |
| Начальный пул | 500,000 ₽ (для MVP) |
| Макс. одиночный платёж | 300,000 ₽ (Full KYC) |
| Spread | 1.5% (включён в курс) |
| Юр. рамка | Договор агентирования с банком-партнёром |

### Почему не Variant B (Instant Exchange Partner)
- Зависимость от SLA третьей стороны (5-8 сек не гарантировано)
- Доп. комиссия провайдера поверх spread
- Сложнее контролировать UX

### Pool Rebalance Flow
```
1. Pool balance < 30% threshold
2. Alert → admin dashboard
3. Sell accumulated crypto on exchange (Binance/OKX)
4. Wire fiat to pool account
5. Pool replenished
```

---

## 2. Payment State Machine

### States
```
INIT ──→ RATE_LOCKED ──→ DEBIT_RESERVED ──→ DEBIT_CONFIRMED ──→ FIAT_SENT ──→ SETTLED
  │          │                 │                    │                │
  │          │                 │                    │                └──→ FAILED (fiat error)
  │          │                 │                    └──→ FAILED (confirm error)
  │          │                 └──→ REVERSED (auto-release TTL 60s)
  │          └──→ EXPIRED (rate TTL 30s)
  └──→ FAILED (parse/validation error)
```

### Transition Table

| From | To | Trigger | Side Effects |
|------|----|---------|-------------|
| — | INIT | `POST /payment/preview` (QR parsed) | Parse QR, validate amount |
| INIT | RATE_LOCKED | Rate fetched + locked | Redis: rate lock (TTL 30s), Preview returned to user |
| RATE_LOCKED | EXPIRED | TTL 30s elapsed, no confirm | Redis cleanup, payment closed |
| RATE_LOCKED | DEBIT_RESERVED | `POST /payment/confirm` (PIN valid) | Ledger: HOLD entry, Redis: user payment lock |
| DEBIT_RESERVED | REVERSED | TTL 60s elapsed, fiat not sent | Ledger: RELEASE entry (undo hold), balance restored |
| DEBIT_RESERVED | DEBIT_CONFIRMED | Hold verified | Internal state (immediate transition) |
| DEBIT_CONFIRMED | FIAT_SENT | Settlement worker sends fiat | Bank API call initiated |
| FIAT_SENT | SETTLED | Bank confirms payment | Ledger: HOLD → DEBIT finalized, audit trail |
| FIAT_SENT | FAILED | Bank rejects / timeout | Ledger: RELEASE, balance restored, user notified |
| Any error state | REVERSED | Manual/auto reversal | Ledger: compensating entry, balance restored |

### Invariants
1. **Balance = SUM(CREDIT) - SUM(DEBIT) - SUM(HOLD) + SUM(RELEASE)**
2. **Every HOLD must resolve to either DEBIT or RELEASE** (enforced by TTL worker)
3. **One active payment per user** (Redis mutex `payment_lock:{userId}`)
4. **Idempotency key** on every payment request (prevents multi-click)

---

## 3. Sequence Diagram

```
User              TG Mini App           API                  Redis           Ledger/DB         Settlement Worker    Bank
 │                    │                  │                     │                │                    │                │
 │──scan QR──────────→│                  │                     │                │                    │                │
 │                    │──POST /preview──→│                     │                │                    │                │
 │                    │                  │──parse QR───────────│                │                    │                │
 │                    │                  │──fetch rate─────────│                │                    │                │
 │                    │                  │──lock rate──────────→│ SET rate:{id}  │                    │                │
 │                    │                  │                     │ TTL=30s        │                    │                │
 │                    │                  │──create payment─────│────────────────→│ status=RATE_LOCKED │                │
 │                    │←─preview data────│                     │                │                    │                │
 │←─show preview──────│                  │                     │                │                    │                │
 │                    │  [timer 30s]     │                     │                │                    │                │
 │──enter PIN────────→│                  │                     │                │                    │                │
 │                    │──POST /confirm──→│                     │                │                    │                │
 │                    │                  │──check idempotency──→│ SETNX idem:{key}                   │                │
 │                    │                  │──acquire user lock──→│ SETNX lock:{uid}                   │                │
 │                    │                  │──verify PIN─────────│                │                    │                │
 │                    │                  │──verify rate lock───→│ GET rate:{id}  │                    │                │
 │                    │                  │──check limits───────│────────────────→│                    │                │
 │                    │                  │──create HOLD────────│────────────────→│ ledger: HOLD entry │                │
 │                    │                  │──update status──────│────────────────→│ DEBIT_RESERVED     │                │
 │                    │                  │──enqueue settlement─│────────────────│────────────────────→│                │
 │                    │←─confirmed───────│                     │                │                    │                │
 │←─processing screen─│                  │                     │                │                    │                │
 │                    │                  │                     │                │                    │──send fiat────→│
 │                    │                  │                     │                │                    │               │
 │                    │                  │                     │                │                    │←─ack/confirm──│
 │                    │                  │                     │                │←───SETTLED──────────│                │
 │                    │                  │                     │                │ ledger: finalize    │                │
 │                    │←─SSE: settled────│                     │                │                    │                │
 │←─success screen────│                  │                     │                │                    │                │
```

---

## 4. Rate Source + Lock

| Параметр | Значение |
|----------|----------|
| Источники | Binance + OKX + Bybit (агрегация) |
| Метод агрегации | Медиана 3 бирж |
| Обновление | Каждые 5 сек (Redis cache) |
| Rate lock TTL | 30 сек |
| Lock момент | При создании preview (RATE_LOCKED) |
| Spread | 1.5% добавляется к медианному курсу |
| Circuit breaker | Если spread между биржами >3% → отклоняем платёж |

### Rate Lock Storage (Redis)
```
Key:    rate_lock:{paymentId}
Value:  { rate: 90.04, pair: "USDT_RUB", lockedAt: timestamp, expiresAt: timestamp }
TTL:    30s
```

---

## 5. Risk / Limits

### Лимиты по KYC уровню

| Проверка | Где | KYC None | KYC Basic | KYC Full |
|----------|-----|----------|-----------|----------|
| Макс. транзакция | PaymentService.confirm | 1,000 ₽ | 50,000 ₽ | 300,000 ₽ |
| Макс. за день | LimitService.checkDaily | 5,000 ₽ | 150,000 ₽ | 1,000,000 ₽ |
| Макс. за месяц | LimitService.checkMonthly | 15,000 ₽ | 1,000,000 ₽ | 10,000,000 ₽ |
| Макс. платежей/день | LimitService.checkCount | 5 | 20 | 100 |

### Velocity Checks

| Check | Rule | Action |
|-------|------|--------|
| Rapid fire | >3 payment attempts in 10 sec | Block 5 min, log alert |
| Amount spike | Single TX > 3x avg of last 10 TX | Require additional PIN |
| New account | Account < 24h old | Max 3,000 ₽/day regardless of KYC |
| Freeze flag | user.isBlocked = true | Reject all operations |
| Pool low | Fiat pool < 10% | Reject payments > 10,000 ₽ |

### Where checks happen
```
POST /payment/confirm
  ├── 1. Idempotency check (Redis SETNX)
  ├── 2. User lock (Redis SETNX, TTL 60s)
  ├── 3. PIN verification
  ├── 4. Rate lock validation (not expired)
  ├── 5. Balance check (ledger)
  ├── 6. KYC limit check (per-tx, daily, monthly)
  ├── 7. Velocity check (rapid fire, spike)
  ├── 8. Freeze flag check
  ├── 9. Pool availability check
  └── 10. HOLD creation (atomic, in DB transaction)
```

---

## 6. API Contract (OpenAPI)

### POST /api/payment/preview
```yaml
summary: Parse QR, calculate amounts, lock rate
request:
  body:
    qrData: string        # raw QR content
    payNetwork: string     # "TRON_USDT" | "TON"
response:
  200:
    paymentId: string      # UUID
    fiatAmount: number     # e.g. 850.00
    fiatCurrency: string   # "RUB"
    cryptoAmount: string   # "9.58"
    cryptoNetwork: string  # "TRON_USDT"
    rate: string           # "90.04"
    spread: string         # "1.50%"
    fee: string            # "0.14 USDT"
    totalCrypto: string    # "9.58 USDT"
    recipient: string      # "ООО Пятёрочка"
    expiresAt: string      # ISO timestamp (now + 30s)
    expiresIn: number      # 30 (seconds)
  400:
    message: string        # "Invalid QR" / "Insufficient balance"
```

### POST /api/payment/confirm
```yaml
summary: Verify PIN, create HOLD, enqueue settlement
headers:
  Idempotency-Key: string  # UUID (required)
request:
  body:
    paymentId: string      # from preview
    pin: string            # 4-6 digits
response:
  200:
    paymentId: string
    status: "DEBIT_RESERVED"
    estimatedCompletion: number  # seconds (typically 2-5)
  400:
    message: string        # "Rate expired" / "Limit exceeded" / "Insufficient balance"
  409:
    message: string        # "Payment already processing" (idempotency)
  423:
    message: string        # "Another payment in progress" (user lock)
  429:
    message: string        # "Too many attempts" (velocity)
```

### GET /api/payment/{paymentId}/status
```yaml
summary: Poll payment status (also available via SSE)
response:
  200:
    paymentId: string
    status: string         # RATE_LOCKED|DEBIT_RESERVED|FIAT_SENT|SETTLED|FAILED|REVERSED|EXPIRED
    fiatAmount: number
    cryptoAmount: string
    recipient: string
    settledAt: string?     # ISO timestamp
    failureReason: string? # if FAILED
    txHash: string?        # blockchain tx if applicable
```

### GET /api/payment/{paymentId}/events (SSE)
```yaml
summary: Server-Sent Events for real-time status updates
response:
  text/event-stream:
    event: status_change
    data: { status, timestamp }
```

---

## 7. Ledger Entry Types for Payments

| Type | Entry | When |
|------|-------|------|
| HOLD | `{ type: DEBIT, subtype: HOLD, reference: "hold:{paymentId}" }` | Confirm → reserve funds |
| RELEASE | `{ type: CREDIT, subtype: RELEASE, reference: "release:{paymentId}" }` | Timeout/failure → restore funds |
| SETTLE | `{ type: DEBIT, subtype: SETTLE, reference: "settle:{paymentId}" }` | Settlement confirmed → finalize |
| FEE | `{ type: DEBIT, subtype: FEE, reference: "fee:{paymentId}" }` | Fee charged at settlement |

### Balance calculation with holds
```
Available balance = SUM(CREDIT) - SUM(DEBIT where subtype != HOLD) - SUM(active HOLDs)
Total balance     = SUM(CREDIT) - SUM(DEBIT where subtype = SETTLE or FEE)
```

---

## 8. QA Test Plan — Payment States & Races

### Happy Path
| # | Test | Expected |
|---|------|----------|
| P-01 | QR scan → preview → confirm → settled | <5 sec, status SETTLED, balance correct |
| P-02 | Preview → wait 25 sec → confirm | Still works (within 30s TTL) |
| P-03 | Multiple successful payments in sequence | Each deducted correctly, ledger consistent |

### Timeout / Expiry
| # | Test | Expected |
|---|------|----------|
| P-10 | Preview → wait 31 sec → confirm | 400 "Rate expired", status EXPIRED |
| P-11 | Confirm → fiat not sent within 60s | Status REVERSED, balance restored |
| P-12 | Confirm → fiat fails → auto-retry → still fails | REVERSED after max retries, balance restored |

### Race Conditions / Double-Spend
| # | Test | Expected |
|---|------|----------|
| P-20 | 5 rapid confirm clicks (same idempotency key) | Only 1 processed, 4 return 409 |
| P-21 | 5 rapid confirm clicks (DIFFERENT keys) | Only 1 processed, 4 return 423 (user lock) |
| P-22 | 2 concurrent payments (2 browser tabs) | 1 succeeds, 1 gets 423 |
| P-23 | Payment + simultaneous balance query | Balance shows HOLD (reduced available) |
| P-24 | Payment confirm + account freeze at same time | Freeze wins if before HOLD; otherwise payment completes |

### Limits & Risk
| # | Test | Expected |
|---|------|----------|
| P-30 | Payment exceeding per-tx limit | 400 "Exceeds transaction limit" |
| P-31 | 6th payment of the day (KYC None, limit 5) | 400 "Daily limit reached" |
| P-32 | >3 attempts in 10 sec | 429 "Too many attempts", 5 min cooldown |
| P-33 | Payment when pool < 10% and amount > 10K | 400 "Service temporarily unavailable" |

### Recovery & Audit
| # | Test | Expected |
|---|------|----------|
| P-40 | Crashed during HOLD creation | On restart: no orphan holds (DB transaction) |
| P-41 | Crashed after HOLD, before fiat | Worker picks up, retries fiat or reverses |
| P-42 | Verify full audit trail for any payment | All state transitions logged with timestamps |
| P-43 | Reconciliation: FIAT_SENT but not SETTLED after 1h | Auto-alert, manual review queue |

---

*Sprint 3 pre-code decisions locked. Moving to implementation.*
