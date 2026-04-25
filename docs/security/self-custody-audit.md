# Self-Custody Security Audit

**Date:** 2026-04-24
**Scope:** Self-custody wallet feature (hybrid model, TRON USDT)
**Auditor:** Claude (automated review)

---

## 1. Backend Endpoints

### POST /wallet/register-address

| Check | Status | Notes |
|-------|--------|-------|
| Auth required | PASS | JwtAuthGuard on all routes |
| Address format validation | PASS | DTO regex `^T[1-9A-HJ-NP-Za-km-z]{33}$` |
| Duplicate prevention | PASS | Checks existing wallet before create |
| **Rate limiting** | **FAIL** | No per-user rate limit. Attacker could spam register attempts |
| **One address per network** | **PASS** | `findUnique` by userId+network, throws if exists |
| Network restriction | PASS | `@IsIn(['TRON_USDT'])` in DTO |

**Recommendation:** Add `@Throttle()` decorator (e.g., 3 requests/minute) to prevent abuse.

### POST /wallet/notify-tx

| Check | Status | Notes |
|-------|--------|-------|
| Auth required | PASS | |
| Trusted flag | PASS | `metadata: { trusted: false }` — server never trusts frontend claims |
| Idempotent | PASS | Checks `findUnique({ where: { txHash } })` before creating |
| Amount injection | LOW RISK | Amount stored from frontend, but marked untrusted. DepositWatch is source of truth |

### POST /wallet/build-tx

| Check | Status | Notes |
|-------|--------|-------|
| Auth required | PASS | |
| Custody check | PASS | Verifies `wallet.custody === 'SELF_CUSTODY'` |
| Address validation (to) | **WARN** | DTO has no address format validation on `to` field. TronService validates internally but DTO should catch early |
| Amount validation | PASS | `@Min(0.000001)` |
| **No max amount check** | **INFO** | Server doesn't enforce max. Acceptable — user controls their own wallet |

**Recommendation:** Add `@Matches(/^T[1-9A-HJ-NP-Za-km-z]{33}$/)` to `BuildTxDto.to`.

### POST /wallet/relay

| Check | Status | Notes |
|-------|--------|-------|
| Auth required | PASS | |
| Raw data check | PASS | Validates `raw_data` or `rawData` exists |
| **Signature verification** | **CRITICAL** | Server does NOT verify that the signed tx was actually signed by the registered wallet address. Attacker could relay any valid signed tx |
| Wallet ownership | PARTIAL | Checks user has a SELF_CUSTODY wallet, but doesn't verify tx sender matches wallet.address |

**CRITICAL FIX NEEDED:** Before broadcasting, extract the sender address from `signedTx` and verify it matches `wallet.address`. Without this, any authenticated user could relay transactions not belonging to their wallet.

---

## 2. Frontend Crypto (lib/crypto.ts)

| Check | Status | Notes |
|-------|--------|-------|
| PBKDF2 iterations | PASS | 100,000 — acceptable for mobile |
| Salt generation | PASS | `crypto.getRandomValues(new Uint8Array(16))` — 128-bit random salt |
| IV generation | PASS | `crypto.getRandomValues(new Uint8Array(12))` — 96-bit random IV per encryption |
| AES-GCM 256-bit | PASS | Standard authenticated encryption |
| Key non-extractable | PASS | `extractable: false` in deriveKey |
| PIN entropy | **WARN** | 6-digit PIN = ~20 bits entropy. PBKDF2 mitigates but offline brute-force of localStorage data is feasible (~17 minutes at 100k iterations on modern GPU) |
| **Private key in memory** | **WARN** | `privateKey` stored in Zustand state (JS heap). Accessible via devtools/extensions. Cleared on lock. Acceptable for MVP |
| Mnemonic validation | **WARN** | Only checks word count (24). No BIP39 wordlist checksum validation. Invalid words would pass validation but fail at TronWeb |
| Storage location | INFO | localStorage — cleared on app uninstall, accessible by same-origin JS. Acceptable for TMA MVP |

---

## 3. Auto-Lock

| Check | Status | Notes |
|-------|--------|-------|
| Visibility change | PASS | 30s timer on `document.hidden` |
| Page unload | PASS | Immediate lock on `pagehide` + `beforeunload` |
| Timer cleanup | PASS | `clearTimeout` on return to visible |
| **Tab switching without closing** | **WARN** | 30s window where key remains in memory after switching tabs. Acceptable tradeoff for UX |

---

## 4. PIN Brute-Force Protection

| Check | Status | Notes |
|-------|--------|-------|
| Failure counter | PASS | Increments per wrong attempt |
| Lockout threshold | PASS | 5 failures triggers lockout |
| Exponential backoff | PASS | `5 * 2^(failures - 5)` minutes |
| **Client-side only** | **WARN** | Lockout state in localStorage. Can be cleared by attacker with device access. Acceptable — if attacker has device access, they have localStorage access anyway |
| Lockout survives refresh | PASS | Persisted in localStorage |

---

## 5. Server-Side Key Safety

| Check | Status | Notes |
|-------|--------|-------|
| No seed on server | PASS | Server never receives mnemonic or private key |
| No key logging | PASS | Logger calls contain userId, txHash, address — no secrets |
| notify-tx untrusted | PASS | `{ trusted: false }` metadata |
| build-tx returns unsigned | PASS | No private key involved server-side |

---

## Summary

### Critical Issues (Must Fix)

1. **Relay endpoint signature verification** — `POST /wallet/relay` does not verify that the signed transaction sender matches the user's registered wallet address. An authenticated user could potentially relay arbitrary transactions.

### Important Recommendations

2. **Rate limit on register-address** — Add `@Throttle(3, 60)` to prevent abuse
3. **Validate `to` address format in BuildTxDto** — Add TRON address regex

### Informational / Accepted Risks (MVP)

4. PIN entropy (6 digits, ~20 bits) — mitigated by PBKDF2 100k iterations
5. Private key in JS heap while unlocked — cleared on lock, acceptable for TMA
6. Client-side lockout bypassable with device access — inherent to client-side model
7. Mnemonic validation is word-count only — TronWeb will reject invalid words at derivation time

---

### Risk Rating: MEDIUM

The relay endpoint signature gap is the most significant issue. All other findings are acceptable for an MVP with the documented mitigations in place.
