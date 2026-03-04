# P0-5 Ledger concurrency safety proof

## Implemented approach
- `SERIALIZABLE` isolation for wallet mutations.
- per-wallet DB advisory lock (`pg_advisory_xact_lock(hashtext(userId:walletId))`) inside transaction.
- retries on serialization failure (`P2034`) up to 5 attempts.
- debit/hold/release executed through the same guarded transaction helper.

## Why race on lastEntry is removed
`lastEntry -> compute -> insert` now runs under wallet-scoped DB lock in one serializable transaction.
Concurrent writers for same wallet cannot interleave unsafely.

## Stress proof (>=1000 ops, multi-user)
```bash
cd /Users/e53f/.openclaw/workspace/cryptowallet
npm run ledger:stress
```
Expected output: `Ledger stress (1000 ops, multi-user): PASS`

## Verified invariants
For each user/wallet after stress:
1. `SUM(credits) - SUM(debits) >= 0`
2. `last ledger balance == computed balance`
