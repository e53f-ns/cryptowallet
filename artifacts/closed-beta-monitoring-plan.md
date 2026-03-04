# Closed beta monitoring plan (testnet)

Status: **PENDING — enable after final E2E is green**

## Scope
- 5–20 invited users in Telegram Mini App (testnet only)
- daily reconciliation report
- incident tracking for payment lifecycle mismatches

## Daily checks
1. `GET /api/admin/reconciliation/report`
2. count of `MANUAL_REVIEW` and stale `PROCESSING`
3. webhook reject/duplicate rate
4. failed PIN attempts / account lock spikes

## Exit criteria to start beta
- `tests/e2e-testnet.test.ts` all green
- no reconciliation drift in 24h soak
- Telegram Mini App device verification artifacts collected

## Rollback criteria
- reconciliation drift exceeded threshold
- repeated duplicate/invalid webhook anomalies
- unauthorized admin access attempt
