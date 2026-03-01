# Integration Sprint — Real Money Validation

**Статус:** IN PROGRESS
**Цель:** Проверить систему на реальных деньгах в ограниченном объёме
**Критерий успеха:** Деньги не теряются, ledger сходится, платёж < 5 сек

---

## Честный статус (pre-sprint)

| Компонент | Текущий статус | Target |
|-----------|---------------|--------|
| Blockchain | Mock/stub | Testnet → Mainnet |
| Deposit Monitor | Fake polling | Real on-chain polling |
| Fiat Settlement | `Math.random()` | Real provider API |
| Prefunded Pool | Doesn't exist | Real bank account |
| Reconciliation | Logs only | Actual ledger↔chain↔fiat reconcile |
| Rate Aggregation | Real APIs + fallback | Real APIs, no fallback |

---

## Plan

### Phase 1: Testnet On-Chain (No Real Money Yet)

**1.1 TRON Testnet (Nile)**
- [ ] Switch deposit monitor to Nile testnet RPC
- [ ] Generate real TRC-20 USDT testnet addresses
- [ ] Monitor real testnet transactions (TronGrid Nile API)
- [ ] Confirm: deposit detected → ledger credited → balance shows
- [ ] Confirm: 19-block confirmation wait works correctly

**1.2 TON Testnet**
- [ ] Switch to TON testnet (testnet.toncenter.com)
- [ ] Generate testnet TON addresses
- [ ] Monitor deposits via TON HTTP API
- [ ] Confirm: 1-block confirmation, balance credited

**1.3 Ledger Integrity**
- [ ] After 10+ testnet deposits: `SUM(credits) - SUM(debits) == expected`
- [ ] No orphan entries, no duplicates (idempotency verified)
- [ ] Balance cache (Redis) matches ledger (DB)

### Phase 2: Fiat Provider Integration

**2.1 Provider Selection**
- [ ] Evaluate: Tinkoff API / Modulbank / YooKassa / Custom bank partner
- [ ] Sign agreement, get API credentials
- [ ] Implement real `sendFiat()` replacing mock
- [ ] SBP payment via provider API
- [ ] Card payment via provider API

**2.2 Prefunded Pool Setup**
- [ ] Open dedicated bank account for fiat pool
- [ ] Initial funding: 50,000 ₽ (test amount)
- [ ] Implement pool balance monitoring (provider API → Redis)
- [ ] Alert when pool < 30% threshold
- [ ] Implement pool rebalance trigger (manual for MVP)

**2.3 Rate Lock Validation**
- [ ] Verify rate from 3 exchanges is within 1% of each other
- [ ] Verify spread calculation is correct
- [ ] Verify rate lock holds for exactly 30 seconds
- [ ] No rate manipulation possible between preview and confirm

### Phase 3: End-to-End Money Flow

**3.1 Deposit → Balance**
```
Real USDT sent → Monitor detects → 19 confirmations → Ledger CREDIT → Balance shows
```
- [ ] Test with 1 USDT (mainnet, minimal amount)
- [ ] Verify exact amount credited (no dust loss)
- [ ] Verify txHash stored correctly

**3.2 Balance → Payment → Fiat**
```
QR scan → Preview (rate locked) → PIN → HOLD → Settlement → Fiat sent → SETTLED
```
- [ ] Real QR from a test merchant
- [ ] Real fiat payment via provider
- [ ] Verify: crypto deducted == fiat sent / rate
- [ ] Verify: fee calculation correct

**3.3 Balance → Withdrawal → Fiat**
```
Withdrawal request → HOLD → Fiat sent to card/SBP → SETTLED
```
- [ ] Real withdrawal to test card
- [ ] Verify amount received = amount - fee

### Phase 4: Reconciliation

**4.1 Hourly Reconciliation Job**
```
For each user:
  on_chain_deposits = SUM(confirmed blockchain deposits)
  ledger_credits = SUM(ledger CREDIT entries)
  ledger_debits = SUM(ledger DEBIT entries, excl HOLDs)
  expected_balance = ledger_credits - ledger_debits
  actual_balance = last ledger entry balance
  
  ASSERT on_chain_deposits == ledger_credits (for deposits)
  ASSERT expected_balance == actual_balance
  ASSERT no active HOLDs older than 60 seconds
```

**4.2 Daily Reconciliation**
```
  fiat_pool_start = pool balance at 00:00
  fiat_sent = SUM(settled payments + withdrawals)
  fiat_pool_end = pool balance now
  
  ASSERT fiat_pool_start - fiat_sent ≈ fiat_pool_end (within tolerance)
  ASSERT no FIAT_SENT transactions without matching bank confirmation
  ASSERT no DEBIT_RESERVED transactions older than 1 hour
```

**4.3 Drift Detection**
- [ ] Any discrepancy > 0.01 USDT → ALERT + auto-pause new transactions
- [ ] Any fiat discrepancy > 10 RUB → ALERT + manual review required
- [ ] Dashboard: reconciliation status (last run, drift amount, health)

### Phase 5: Failure Recovery

**5.1 Worker Restart Survival**
- [ ] Kill deposit monitor mid-processing → restart → no missed deposits
- [ ] Kill settlement worker mid-processing → restart → no double-fiat
- [ ] Kill during HOLD creation → restart → no orphan holds
- [ ] Test: `docker compose down && docker compose up` → system recovers

**5.2 Stuck Transaction Cleanup**
- [ ] DEBIT_RESERVED > 60s → auto-REVERSED with ledger RELEASE
- [ ] FIAT_SENT > 1h without confirmation → alert + manual queue
- [ ] RATE_LOCKED > 30s → auto-EXPIRED

**5.3 Race Conditions (Real)**
- [ ] 5 rapid payment confirms → only 1 succeeds
- [ ] Payment + simultaneous withdrawal → one blocked
- [ ] Deposit arriving during payment → balance correct after both

---

## Acceptance Criteria

| # | Criteria | Verified |
|---|---------|----------|
| 1 | Real USDT deposit → correct balance | ☐ |
| 2 | Real P2C payment → fiat received by merchant | ☐ |
| 3 | Real withdrawal → fiat on card/SBP | ☐ |
| 4 | Ledger == on-chain (zero drift after 50 txns) | ☐ |
| 5 | Ledger == fiat pool (< 10 RUB drift) | ☐ |
| 6 | No double-debit on 5 rapid clicks | ☐ |
| 7 | Stuck payments auto-close, balance correct | ☐ |
| 8 | Worker survives restart, no data loss | ☐ |
| 9 | Payment < 5 sec (happy path with prefunded pool) | ☐ |
| 10 | Full audit trail for every transaction | ☐ |

---

## Blockers

| Blocker | Owner | Status |
|---------|-------|--------|
| Fiat provider agreement | Alex (CEO) | 🔴 Not started |
| Bank account for pool | Alex (CEO) | 🔴 Not started |
| TRON mainnet wallet (hot) | Max (Dev) | Can start on testnet |
| TON mainnet wallet | Max (Dev) | Can start on testnet |
| Test merchant for QR | Alex (CEO) | 🔴 Need a partner |

---

## Order of Implementation

```
Week 1: Phase 1 (Testnet on-chain) — Max can start NOW
Week 1: Phase 4.1-4.3 (Reconciliation job) — Max parallel
Week 2: Phase 2 (Fiat provider) — blocked on Alex's agreements
Week 2: Phase 5 (Failure recovery tests) — Max + Kate
Week 3: Phase 3 (E2E real money) — requires Phase 1 + 2
Week 3: Final acceptance testing — Kate
```

**Max starts Phase 1 immediately. Alex works on business agreements in parallel.**
