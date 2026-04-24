# RightWallet Test Report — Friday

## 1. Frontend (Telegram Mini App)

**Status:** Dev server starts successfully on `http://localhost:5173/` (Vite).

**Screenshot:** The app loads but shows "Ошибка подключения / HTTP 500" because the API backend is not running locally. This is expected — the frontend needs the API for initialization.

## 2. Tests

| Test | Command | Result |
|------|---------|--------|
| TG initData smoke | `npm run tg:smoke` | ✅ PASS |
| PIN verify unit | `npm run pin:unit` | ❌ FAIL — `this.redis.get is not a function` |
| Admin RBAC unit | `npm run admin:rbac:unit` | ✅ PASS |
| Webhook security smoke | `npm run webhook:smoke` | ❌ FAIL — `PAYOUT_PROVIDER=stub forbidden in production` |

**PIN test failure:** The test mocks Redis incorrectly. `pin.service.ts` calls `this.redis.get()` but the test's mock doesn't expose this method properly.

**Webhook test failure:** Hardcoded check `process.env.NODE_ENV === 'production'` triggers even in test because the environment isn't properly mocked.

## 3. Self-Custody Analysis

### ✅ Good

- **Seed is client-side only** — `frontend/tg-mini-app/src/stores/selfCustody.ts` stores mnemonic encrypted in `localStorage`. Never sent to server.
- **AES-GCM encryption** — `frontend/tg-mini-app/src/lib/crypto.ts` uses PBKDF2 (100k iterations) + AES-GCM-256. Salt and IV are random per encryption.
- **PIN lockout** — 5 attempts max, exponential backoff (1min → 2min → 4min → ... capped at 1hr). Both client-side (`localStorage`) and server-side (Redis + DB) lockouts exist.
- **Private key never persisted** — Only decrypted into memory on unlock. Cleared on `lock()`.
- **Auto-lock** — `useAutoLock.ts` hook locks wallet after inactivity.

### ⚠️ Concerns

1. **Mnemonic validation only checks word count** — `validateMnemonic()` accepts ANY 24 words, not BIP39 checksum validation. Users could import invalid seeds.
2. **No `tronweb` version pinning for security** — TronWeb loaded dynamically. Supply chain risk if CDN/compromised.
3. **Seed export returns raw mnemonic** — `exportMnemonic()` decrypts and returns full seed. No additional auth beyond PIN.
4. **Hardcoded Shasta testnet as fallback** — `crypto.ts` falls back to `https://api.shasta.trongrid.io` if env var missing. Could confuse mainnet users.
5. **`localStorage` is not secure storage** — Encrypted seed is in localStorage. Malicious browser extensions can read it. Consider `IndexedDB` or `sessionStorage` at minimum.
6. **No `wipe()` on too many failed unlocks** — After lockout expires, attacker can retry indefinitely. No auto-wipe.

## 4. API Security Observations

### PIN Service (`auth/pin.service.ts`)
- Exponential backoff with Redis is solid.
- `bcrypt.compare` with salt 12 is reasonable.
- **Issue:** The pin:unit test mock is broken (redis mock doesn't have `.get()`).

### Payment Flow (`payment/`)
- Rate lock (30s), idempotency key, user payment lock (one-at-a-time), velocity check — all good.
- PIN required for confirm.
- **Issue:** `checkVelocity()` says "Подождите 5 минут" but lockout window is only 10 seconds.

### Transfer Flow (`transfer/`)
- P2P transfer between users. No PIN verification on execute! Only preview checks balance.
- **Critical:** `transfer.controller.ts` passes `idempotencyKey || `${req.user.id}:${Date.now()}`` — if header missing, fallback is NOT idempotent (timestamp changes). Race condition possible.
- **Issue:** `transfer.service.ts` debit+credit are not atomic — if server crashes between debit and credit, money disappears.

### Wallet (`wallet/`)
- Vault-backed key generation in production. Dev fallback uses SHA256 hash of userId+network+JWT_SECRET.
- **Issue:** `getAvailableBalance()` in `ledger.service.ts` returns cached balance, NOT balance minus holds. The comment says "available = current running balance" but this is wrong — holds are DEBIT entries so they reduce balance. The logic seems confused.
- **Issue:** `buildUsdtTransfer` in `tron.service.ts` uses `Math.round(amount * 1e6)` — could lose precision for large amounts.

## 5. Race Conditions / Bugs

1. **Transfer execute not atomic** — Debit then credit in separate calls. Crash between = lost funds.
2. **Idempotency key fallback in transfer** — Not actually idempotent.
3. **Rate lock TTL vs HOLD TTL mismatch** — Rate lock expires in 30s, hold in 60s. If rate expires but hold exists, stale data possible.
4. **Concurrent wallet creation** — `getDepositAddress` uses `upsert` but the catch block re-reads. Under heavy load could return wrong wallet.

## 6. Key Leak / Secret Exposure

- **No hardcoded secrets found** in payment/transfer/wallet.
- `JWT_SECRET` has `'dev-secret-change-in-production'` fallback in `auth.service.ts` — dangerous if deployed without env var.
- `TRONGRID_API_KEY` falls back to empty string — could hit rate limits.
- Dev address generation uses `process.env.JWT_SECRET` in hash — if JWT_SECRET is weak/predictable in dev, addresses are predictable.

---

*Report by Friday, compiled from direct code inspection.*
