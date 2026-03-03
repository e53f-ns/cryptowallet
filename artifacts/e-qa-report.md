# E-block QA report

Generated: 2026-03-04

## 1) Sticky CTA

Implemented:
- sticky footer CTA for scan/confirm/continue/retry actions
- safe-area support via `env(safe-area-inset-bottom)`
- compact layout for small screens (`max-height: 720px`)

Proof screenshots:
- `artifacts/e-sticky-cta-iphone-se.png`
- `artifacts/e-sticky-cta-galaxy-s9.png`

## 2) Production-ready without bank (testnet path)

Executed checks:
- `npx tsx tests/e2e-testnet.test.ts` → **10 passed / 0 failed**
- `npx tsx tests/onboarding-readiness.test.ts` → **10 users created**

Coverage mapping:
- registration: onboarding test creates 10 clean users
- address/deposit/balance/payment/reconciliation path: e2e testnet suite
- mainnet explicit flag guard: already enforced in prior commits (`aa27d98`)
- no dev fallback in production: prior fail-fast gates (`aa27d98`)

## 3) QA table: 10/10 registrations

| # | Registration | Result |
|---|---|---|
| 1 | onboard test user 1 | PASS |
| 2 | onboard test user 2 | PASS |
| 3 | onboard test user 3 | PASS |
| 4 | onboard test user 4 | PASS |
| 5 | onboard test user 5 | PASS |
| 6 | onboard test user 6 | PASS |
| 7 | onboard test user 7 | PASS |
| 8 | onboard test user 8 | PASS |
| 9 | onboard test user 9 | PASS |
| 10 | onboard test user 10 | PASS |

Summary: **10/10 PASS**

## 4) Devices / Telegram version matrix

| Device profile | Engine | Telegram version |
|---|---|---|
| iPhone SE (Playwright emulation) | WebKit 26.0 | N/A (WebView emulation) |
| iPhone 13 (Playwright emulation) | WebKit 26.0 | N/A (WebView emulation) |
| Pixel 5 (Playwright emulation) | Chromium 145 | N/A (WebView emulation) |
| Galaxy S9+ (Playwright emulation) | Chromium 145 | N/A (WebView emulation) |

## 5) Remaining risks

1. Telegram app versions were not validated on physical devices in this run (emulation only).
2. Onboarding readiness test confirms registration 10/10 but wallet auto-creation depends on `/auth/telegram` runtime flow.
3. Full fiat-bank settlement remains provider-dependent; this block validates no-bank testnet path.
