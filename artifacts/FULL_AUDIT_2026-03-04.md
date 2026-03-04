# Full Security & Architecture Audit — CryptoWallet P2C

**Date:** 2026-03-04
**Scope:** Full codebase from scratch
**Stack:** NestJS, PostgreSQL, Redis, Vault/HSM, Sumsub KYC, Telegram Bot + Mini App

---

## 1. SECURITY

### 1.1 Secrets / Tokens in Code

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| S-1 | **JWT secret hardcoded as fallback** — `'dev-secret-change-in-production'` used in 3 places. If `JWT_SECRET` env var is unset, prod runs with a known secret. | :red_circle: P0 | `apps/api/src/auth/auth.module.ts:17`, `auth.service.ts:78`, `jwt.strategy.ts:12` | Remove fallback. Fail-fast if `JWT_SECRET` missing (add to `runPreflightOrThrow`). |
| S-2 | **Redis password in code** — default `cw_redis_2026` in `settlement.controller.ts:21`, `settlement-worker.ts:24`, `reconciliation.ts:18`, `deposit-monitor.ts:20`, `admin.controller.ts:22`. These standalone Redis clients bypass DI and hardcode credentials. | :red_circle: P0 | Multiple worker/controller files | Extract to env-only `REDIS_URL`; remove default password from code. Use injected `RedisService` instead of standalone `new Redis()`. |
| S-3 | **Vault dev token in docker-compose** — `VAULT_DEV_ROOT_TOKEN_ID: cw-vault-dev-token` and matching `.env.example:38`. Not a real leak (dev only), but this token works if someone copy-pastes .env.example to prod. | :warning: P1 | `docker-compose.yml:38`, `.env.example:38` | Add comment: "DO NOT use in production". Add Vault token to preflight checks. |
| S-4 | **DB password default in docker-compose** — `cw_dev_pass_2026` | :warning: P1 | `docker-compose.yml:9` | Same as above — document clearly, add prod preflight check for strong password. |
| S-5 | **Telegram bot token not in preflight** — `TELEGRAM_BOT_TOKEN` not validated on startup. If empty, `TelegramService` will accept any hash because HMAC of empty secret still produces a value. | :red_circle: P0 | `apps/api/src/auth/telegram.service.ts:14`, `main.ts` (missing) | Add `TELEGRAM_BOT_TOKEN` to `runPreflightOrThrow` for production. |

### 1.2 Vault / HSM

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| V-1 | **Dev fallback generates deterministic addresses** — When Vault is down and `NODE_ENV !== 'production'`, mock addresses derived from `userId + JWT_SECRET || 'dev'`. These are not real blockchain addresses and have no associated keys. | :warning: P1 | `apps/api/src/wallet/wallet.service.ts:91-100` | Already guarded for prod (line 87). OK for closed beta on testnet. For mainnet: ensure this path is dead code. |
| V-2 | **Vault fail-fast works** — `onModuleInit` throws in production if Vault is unreachable. | :white_check_mark: OK | `apps/api/src/vault/vault.service.ts:64-66` | — |
| V-3 | **Key non-exportable** — `exportable: false`, `allow_plaintext_backup: false`, `deletion_allowed: false`. | :white_check_mark: OK | `vault.service.ts:103-105` | — |
| V-4 | **Address derivation is simplified** — `deriveAddress` uses SHA256 of PEM, not proper TRON/TON address derivation from secp256k1/ed25519 public keys. On testnet this works functionally, but real mainnet addresses require proper SDK derivation. | :warning: P1 | `vault.service.ts:363-377` | Before mainnet: integrate TronWeb / @ton/ton for proper address derivation from Vault public keys. |

### 1.3 Webhook Security

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| W-1 | **HMAC signature verification** — Uses `timingSafeEqual`. | :white_check_mark: OK | `settlement-adapter.ts:164-173` | — |
| W-2 | **Replay protection** — 5-min drift window on timestamp. | :white_check_mark: OK | `settlement.controller.ts:76-83` | — |
| W-3 | **Deduplication** — Redis SETNX with 48h TTL on `eventId`. | :white_check_mark: OK | `settlement.controller.ts:86-92` | — |
| W-4 | **Raw body concern** — Controller reads `req.body` but NestJS parses JSON before the handler. `rawBody` isn't explicitly enabled in `NestFactory.create`. If `rawBody: true` isn't set, HMAC is verified against re-serialized JSON which may differ from the original payload. | :red_circle: P0 | `apps/api/src/main.ts:39`, `settlement.controller.ts:56` | Add `rawBody: true` to `NestFactory.create(AppModule, { rawBody: true })` and use `req.rawBody` instead of `JSON.stringify(req.body)`. |
| W-5 | **KYC webhook skips signature when secret is empty** — `if (this.config.webhookSecret)` — if env var missing, signature check is bypassed entirely. | :red_circle: P0 | `apps/api/src/kyc/kyc.service.ts:107-116` | Always verify. Throw if secret is missing in production. Already in preflight but the KYC service itself should not silently skip. |
| W-6 | **KYC webhook uses `!==` instead of `timingSafeEqual`** | :warning: P1 | `kyc.service.ts:113` | Replace with `crypto.timingSafeEqual` to prevent timing attacks. |
| W-7 | **KYC webhook not routed from controller** — `settlement.controller.ts:123` has `// TODO: Route to KycService.handleWebhook()`. The KYC webhook endpoint exists on the KycController but the settlement controller's `/webhook/kyc` just logs. | :warning: P1 | `settlement.controller.ts:123` | Route the webhook to `KycService.processWebhook()` or remove the duplicate endpoint. |

### 1.4 API Auth & Rate Limiting

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| A-1 | **JWT configured** — 15m access, 7d refresh, passport strategy. | :white_check_mark: OK | `auth.module.ts:17-18` | — |
| A-2 | **No global rate limiting (ThrottlerModule)** — Only per-user velocity check in `PaymentService` (3 attempts / 10s). No protection against brute-force on `/auth/telegram`, `/kyc/webhook`, or other endpoints. | :red_circle: P0 | `app.module.ts` (missing) | Add `@nestjs/throttler` globally. Suggested: 100 req/min per IP for API, stricter for auth endpoints. |
| A-3 | **ValidationPipe applied globally** — `whitelist: true`, `forbidNonWhitelisted: true`. | :white_check_mark: OK | `main.ts:54-59` | — |
| A-4 | **No Helmet / security headers** | :warning: P1 | `main.ts` (missing) | Add `app.use(helmet())` for HSTS, X-Frame-Options, CSP, etc. |
| A-5 | **Admin endpoints protected** — `JwtAuthGuard + AdminRoleGuard` at class level. | :white_check_mark: OK | `admin.controller.ts:26` | — |
| A-6 | **PIN verification on payment/withdrawal confirm** | :white_check_mark: OK | `payment.service.ts:190-200`, `withdrawal.service.ts:202-213` | — |
| A-7 | **Refresh token uses same secret as access token** — `this.jwt.sign(payload)` for access vs `this.jwt.sign(payload, { expiresIn: '7d' })` for refresh. Both use the same signing key and there's no `type` claim to distinguish them. A refresh token could be used as access token. | :warning: P1 | `auth.service.ts:98-103` | Add `type: 'access'` / `type: 'refresh'` to JWT payload. Validate type in `JwtStrategy`. Use a separate secret for refresh tokens. |

---

## 2. P2C MECHANISM

### 2.1 Settlement Provider

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| P-1 | **StubPayoutProvider is the ONLY working provider** — `TinkoffPayoutProvider` throws `Error('not yet configured')` on all operations. There is no real bank integration. | :red_circle: P0 | `settlement-adapter.ts:204-208` | Cannot process real fiat payments. This is a Track A blocker — needs real bank partner API before any money flows. |
| P-2 | **Stub guard exists but weak** — `PAYOUT_PROVIDER` defaults to `'stub'` if env var unset. Guard only fires when `NODE_ENV === 'production'`. If NODE_ENV is unset, defaults to `'development'` and stub is used. | :warning: P1 | `settlement-adapter.ts:260-263`, `main.ts:17-19` | Preflight already catches this for prod. OK for beta. |
| P-3 | **sendFiat() in worker is stub** — `Math.random()` determines success (90%), pending (8%), failure (2%). No real bank API call. | :red_circle: P0 | `settlement-worker.ts:454-501` | Same as P-1. Track A dependency. |
| P-4 | **pollFiatConfirmation() is stub** — `Math.random() > 0.3` simulates confirmation. | :red_circle: P0 | `settlement-worker.ts:410` | Same as P-1. |

### 2.2 Edge Cases & Race Conditions

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| E-1 | **Hold expiry auto-reverse works** — `checkExpiredHolds()` runs every 10s, reverses stale `DEBIT_RESERVED`. | :white_check_mark: OK | `settlement-worker.ts:366-393` | — |
| E-2 | **Startup recovery implemented** — Scans stale DEBIT_RESERVED, PROCESSING, RATE_LOCKED on restart. | :white_check_mark: OK | `settlement-worker.ts:37-103` | — |
| E-3 | **PROCESSING not auto-reversed** — Correctly flagged for manual review (fiat may have been sent). | :white_check_mark: OK | `settlement-worker.ts:68-83` | — |
| E-4 | **User payment lock** — One concurrent payment per user via Redis SETNX. | :white_check_mark: OK | `payment.service.ts:167-171` | — |
| E-5 | **Idempotency on confirm** — Redis SETNX by `idempotencyKey`. | :white_check_mark: OK | `payment.service.ts:148-163` | — |
| E-6 | **Lock not released on success path** — `payment_lock:{userId}` is released on error (line 257) and in `cleanup()` after settlement, but between confirm returning `DEBIT_RESERVED` and settlement completing, the lock persists (up to 60s TTL). If user tries another payment in that window, they're blocked. | :warning: P1 | `payment.service.ts:167,257` | By design (one-at-a-time), but document this UX limitation. Consider releasing lock after settlement enqueue if concurrent payments should be allowed. |
| E-7 | **Webhook settle bypasses LedgerService** — `processWebhookPayload` in `settlement.controller.ts:177-203` creates ledger entries directly via raw Prisma, bypassing the serializable advisory lock from `LedgerService.withWalletTx()`. This creates a race window where webhook processing and worker processing could create conflicting ledger entries. | :red_circle: P0 | `settlement.controller.ts:177-203` | Use `LedgerService.settle()` instead of raw Prisma inserts. This ensures advisory locking and serializable isolation. |
| E-8 | **`redis.del('balance:${userId}:*')` doesn't work as pattern** — Redis `DEL` doesn't support glob patterns. This silently fails to invalidate cache. | :warning: P1 | `settlement.controller.ts:207`, `admin.controller.ts:449` | Use `SCAN` + `DEL` or know the specific walletId. |

---

## 3. CODE QUALITY

### 3.1 TODOs in Critical Paths

| # | Finding | Severity | File : Line | Detail |
|---|---------|----------|-------------|--------|
| T-1 | `// TODO: Real Tinkoff Business API call` | :red_circle: P0 | `settlement-adapter.ts:204` | No real bank integration |
| T-2 | `// TODO: Replace with real bank partner API` | :red_circle: P0 | `settlement-worker.ts:459` | Same — core functionality is stubbed |
| T-3 | `// TODO: Call bank API to check payment status` | :red_circle: P0 | `settlement-worker.ts:407` | Fiat confirmation poller is simulated |
| T-4 | `// TODO: Route to KycService.handleWebhook()` | :warning: P1 | `settlement.controller.ts:123` | KYC webhooks not routed |
| T-5 | `// TODO: fetch real-time exchange rates` | :warning: P1 | `wallet.service.ts:21` | Hardcoded rates for balance display |
| T-6 | `// TODO: Send alert via Telegram bot` | :warning: P1 | `reconciliation.ts:106` | Drift alerts only logged, not sent |
| T-7 | `// TODO: Create ledger entry for referral bonus` | :warning: P1 | `referral.service.ts:156` | Referral bonuses not credited |

### 3.2 State Machine

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| SM-1 | **Payment states documented** in `docs/PAYMENT_LIFECYCLE.md`: INIT → RATE_LOCKED → DEBIT_RESERVED → PROCESSING → COMPLETED/FAILED/CANCELLED. | :white_check_mark: OK | — |
| SM-2 | **State transitions NOT enforced by a state machine library** — transitions are implicit via `updatePaymentStatus(id, 'STATUS')` with no guard against invalid transitions (e.g., COMPLETED → PROCESSING). | :warning: P1 | Use a state machine map to validate transitions before applying them. |
| SM-3 | **Status is typed as string at update site** — `status: status as any` bypasses TypeScript enum safety. | :warning: P1 | `payment.service.ts:302` — Use proper `TxStatus` enum. |

### 3.3 Dev-mode Fallbacks

| # | Finding | Severity | File : Line | Fix |
|---|---------|----------|-------------|-----|
| D-1 | **`NODE_ENV || 'development'`** used in 4+ places — if NODE_ENV is unset, ALL prod guards are bypassed. | :red_circle: P0 | `main.ts:8`, `vault.service.ts:64`, `wallet.service.ts:87`, `settlement-adapter.ts:262` | Require `NODE_ENV=production` explicitly in prod deployment. Add to preflight. |
| D-2 | **Exchange rate fallback** — `withdrawal.service.ts:105`: `const rate = rateData?.rawRate || (network === 'TON' ? 400 : 90)` — hardcoded fallback rates. In prod, a stale/missing rate could cause incorrect pricing. | :warning: P1 | `withdrawal.service.ts:105` | Fail if rate is missing rather than falling back to hardcoded values. |

---

## 4. DATABASE

### 4.1 Schema Integrity

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| DB-1 | **Foreign keys present** — User→Wallet, User→Transaction, User→LedgerEntry, Wallet→LedgerEntry, etc. | :white_check_mark: OK | — |
| DB-2 | **Unique constraints proper** — `telegramId`, `email`, `address`, `txHash`, `reference` (ledger), `userId_network` (wallet). | :white_check_mark: OK | — |
| DB-3 | **Indexes adequate** — Composite index on `[userId, walletId, createdAt DESC]` for ledger queries. Status indexes on Transaction. | :white_check_mark: OK | — |
| DB-4 | **Decimal precision** — `Decimal(20,8)` for crypto, `Decimal(20,2)` for fiat. | :white_check_mark: OK | — |
| DB-5 | **JSON fields without indexing strategy** — `metadata Json?` on User, Wallet, Transaction, LedgerEntry. Queries like `metadata: { path: ['providerTxId'], equals: ... }` (settlement.controller.ts:145) do full table scans. | :warning: P1 | Add a GIN index on `Transaction.metadata` or extract frequently queried fields (providerTxId) into dedicated columns. |
| DB-6 | **No `updatedAt` on LedgerEntry** — Ledger entries are immutable (append-only), so this is correct. | :white_check_mark: OK | By design |
| DB-7 | **KycStatus enum has overlapping values** — `NONE, PENDING, ON_HOLD, VERIFIED, REJECTED, ERROR, BASIC, FULL`. `BASIC`/`FULL` overlap with `kycLevel` integer field. | :warning: P1 | `schema.prisma:41-50` — Remove BASIC/FULL from KycStatus or remove kycLevel. Don't model the same concept twice. |

### 4.2 Ledger Logic

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| L-1 | **Serializable isolation + advisory lock** — `pg_advisory_xact_lock(hashtext(userId:walletId))` inside serializable transaction with 5 retry attempts. | :white_check_mark: OK | `ledger.service.ts:26-43` |
| L-2 | **Double-spend prevention** — Balance checked inside lock before debit. | :white_check_mark: OK | `ledger.service.ts:134` |
| L-3 | **Idempotency via unique reference** — P2002 caught and treated as success. | :white_check_mark: OK | `ledger.service.ts:99` |
| L-4 | **Running balance maintained** — Each entry stores the post-operation balance. | :white_check_mark: OK | — |
| L-5 | **`getVerifiedBalance` exists** — Recomputes from SUM(credits) - SUM(debits). | :white_check_mark: OK | `ledger.service.ts:404-422` |
| L-6 | **E2E tests show drift** — `artifacts/e2e-testnet-final-2026-03-04.md`: "Expected 700, got 668" on 100-cycle stress test. 3 of 7 tests failed. | :red_circle: P0 | Ledger drift under load. Investigate — likely related to E-7 (raw Prisma bypass) or concurrent operations missing the advisory lock. |

---

## 5. INFRASTRUCTURE

### 5.1 Observability

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| I-1 | **traceId middleware** — Ingress assigns `x-trace-id`, propagated through payment/settlement/deposit flows. | :white_check_mark: OK | `main.ts:42-48` |
| I-2 | **NestJS Logger used** — `Logger` class instances in services. | :white_check_mark: OK | — |
| I-3 | **No structured logging framework** — Using `console.log` and NestJS `Logger` (which outputs to stdout). No JSON formatting, no log levels management, no log aggregation config. | :warning: P1 | Add Pino or Winston with JSON output for ELK/Datadog/etc. |
| I-4 | **Audit trail in Redis only** — Webhook audit (`audit:webhooks`) and admin actions (`audit:admin:*`) stored in Redis lists with 10K cap. Redis restarts = lost audit data. | :red_circle: P0 | Move audit trail to PostgreSQL for durability. Redis is not a durable store. Financial audit data must survive restarts. |

### 5.2 Health Checks

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| H-1 | **Settlement health endpoint** — `/webhook/settlement/health` delegates to `settlementService.healthCheck()`. | :white_check_mark: OK | `settlement.controller.ts:133-137` |
| H-2 | **Docker healthchecks** — PostgreSQL (`pg_isready`), Redis (`redis-cli ping`), Vault (`vault status`). | :white_check_mark: OK | `docker-compose.yml` |
| H-3 | **No NestJS Terminus health module** — No `/health` or `/ready` endpoints for Kubernetes liveness/readiness probes. | :warning: P1 | Add `@nestjs/terminus` with DB, Redis, Vault checks. |
| H-4 | **No graceful shutdown** — `main.ts` doesn't call `app.enableShutdownHooks()`. | :warning: P1 | Add `app.enableShutdownHooks()` for clean connection release. |

### 5.3 Backup & Persistence

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| B-1 | **PostgreSQL** — Docker volume `pg_data` for persistence. No backup strategy (pg_dump cron, WAL archiving, point-in-time recovery). | :red_circle: P0 | Add automated backup: daily pg_dump to S3 + WAL archiving. For MVP: at minimum daily pg_dump cron with retention. |
| B-2 | **Redis** — Docker volume `redis_data`. No explicit `appendonly yes` or RDB config. Default Redis saves may lose recent data. | :warning: P1 | Add `--appendonly yes` to Redis command in docker-compose. |
| B-3 | **No disaster recovery plan documented** | :warning: P1 | Document RTO/RPO targets and recovery procedures. |

### 5.4 Alerting

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| AL-1 | **Admin alerts endpoint** — `/admin/alerts` checks drift, stuck processing, manual review, pool low, stale deposits. | :white_check_mark: OK | `admin.controller.ts:459-513` |
| AL-2 | **No push alerting** — Alerts are pull-only (admin must check the endpoint). `// TODO: Send alert via Telegram bot` in reconciliation.ts. | :warning: P1 | Implement Telegram bot notifications for CRITICAL alerts. |

---

## 6. COMPLIANCE

### 6.1 KYC / AML

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| C-1 | **Sumsub integration implemented** — Applicant creation, access token, webhook processing for GREEN/RED/ERROR. | :white_check_mark: OK | `kyc.service.ts` |
| C-2 | **Webhook idempotency** — Redis SETNX with 24h TTL on `webhookId`. | :white_check_mark: OK | `kyc.service.ts:120-125` |
| C-3 | **AML screening** — Rule-based scoring (account age, amount, frequency, round amounts). Block threshold at score >= 70. | :white_check_mark: OK | `kyc.service.ts:218-283` |
| C-4 | **KYC audit trail incomplete** — Status changes logged via `console.log` but no durable audit record in DB for KYC status transitions. | :warning: P1 | Create a `KycAuditLog` table tracking all status changes with timestamps, webhook IDs, and admin actions. |
| C-5 | **No sanctions list screening** — AML rules are basic heuristics. No integration with sanctions databases (OFAC, EU, UN). | :warning: P1 | For RU/CIS market: integrate Rosfinmonitoring or similar sanctions screening before full launch. |

### 6.2 Transaction Limits

| # | Finding | Severity | Detail |
|---|---------|----------|--------|
| TL-1 | **Tiered limits implemented** — No KYC (1K/tx, 5K/day), Basic (50K/tx, 150K/day), Full (300K/tx, 1M/day). | :white_check_mark: OK | `limit.service.ts:10-13` |
| TL-2 | **New account restriction** — 3K/day for accounts < 24h old. | :white_check_mark: OK | `limit.service.ts:17-18` |
| TL-3 | **Velocity check** — 3 payment attempts per 10s. | :white_check_mark: OK | `payment.service.ts:286-297` |
| TL-4 | **Limits in Redis, not DB** — Daily/monthly usage tracked in Redis. Redis restart = limits reset to 0, allowing over-limit transactions. | :warning: P1 | Periodically sync Redis usage counters with DB (`UserLimit` table exists but isn't actively used for tracking). |
| TL-5 | **Withdrawal limits differ from payment limits** — `withdrawal.service.ts:275-281` has different numbers than `limit.service.ts`. Not necessarily wrong, but should be explicitly documented. | :warning: P1 | Centralize limit definitions. |

---

## Summary Table

| Category | P0 | P1 | OK |
|----------|-----|-----|-----|
| Security | 5 | 5 | 4 |
| P2C Mechanism | 4 | 2 | 5 |
| Code Quality | 4 | 5 | 1 |
| Database | 1 | 2 | 6 |
| Infrastructure | 2 | 5 | 3 |
| Compliance | 0 | 4 | 3 |
| **Total** | **16** | **23** | **22** |

---

## P0 Blockers — Must Fix Before Launch

1. **S-1** — JWT secret hardcoded fallback `'dev-secret-change-in-production'`
2. **S-2** — Redis password hardcoded in 5+ files via standalone `new Redis()` clients
3. **S-5** — `TELEGRAM_BOT_TOKEN` not validated in preflight; empty token breaks auth
4. **W-4** — Raw body not enabled for webhook signature verification
5. **W-5** — KYC webhook skips signature when secret empty
6. **A-2** — No global rate limiting (ThrottlerModule missing)
7. **D-1** — `NODE_ENV` defaults to `'development'` — all prod guards bypassed if unset
8. **E-7** — Webhook settle bypasses `LedgerService` advisory lock → race condition → drift
9. **L-6** — E2E tests show ledger drift (668 vs expected 700 in 100-cycle test)
10. **I-4** — Financial audit trail stored only in Redis (volatile)
11. **B-1** — No PostgreSQL backup strategy
12. **P-1/P-3/P-4/T-1/T-2/T-3** — All fiat settlement is stubbed (no real bank API)

---

## Verdict

### Is this MVP ready for launch? **NO**

**Rationale:**

The project has solid architectural foundations — double-entry ledger with serializable isolation, Vault-based key management, idempotent operations, traceId propagation, and comprehensive reconciliation. The codebase is well-organized and demonstrates strong awareness of the failure modes in a financial system.

However, **16 P0 blockers** prevent launch:

- **Security critical:** JWT secret fallback, missing rate limiting, webhook signature bypass, raw body not enabled. These are straightforward fixes (hours, not days).
- **Data integrity:** Ledger drift observed in E2E tests. Root cause likely E-7 (raw Prisma in webhook handler bypassing advisory locks). Fix this first, then re-run stress tests.
- **Infrastructure:** No DB backup strategy and audit trail in Redis = unacceptable for a financial product.
- **Core functionality:** All fiat settlement is simulated. Without a real bank partner API (Track A), no actual P2C payments can happen.

**Recommended path to closed beta:**

1. Fix the 6 security P0s (S-1, S-2, S-5, W-4, W-5, A-2) — **~1 day**
2. Fix E-7 (use LedgerService in webhook handler) — **~2 hours**
3. Re-run E2E stress tests to verify L-6 is resolved — **~1 hour**
4. Add PostgreSQL backup cron + move audit to DB — **~1 day**
5. Integrate real bank partner API (Track A) — **timeline depends on partner**

Steps 1-4 unblock closed beta on testnet with stub provider. Step 5 unblocks real money.
