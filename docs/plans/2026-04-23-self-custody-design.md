# Self-Custody Wallet Module — Design Document

**Date:** 2026-04-23
**Status:** Approved
**Author:** Claude + User

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:writing-plans to create the implementation plan from this design.

## Goal

Add a self-custody (non-custodial) wallet mode to the existing RightWallet TMA. Users choose between custodial (Vault-backed, current) and self-custody (seed on device) when creating a wallet. Both modes coexist; existing functionality is unchanged.

## Architecture

**Hybrid model:** two custody modes, one UI surface.

- **Custodial** (existing): private keys in HashiCorp Vault, server signs transactions.
- **Self-custody** (new): BIP39 seed generated and stored on device (localStorage, AES-256-GCM encrypted with PIN). Server never sees keys.

**Tech stack addition:** `tronweb` npm package in frontend for key generation, address derivation, tx building, signing, and direct broadcast.

**Scope:** TRON USDT (testnet) only. TON and EVM chains deferred.

## Data Model

### Prisma schema change

```prisma
enum CustodyType {
  CUSTODIAL
  SELF_CUSTODY
}

model Wallet {
  // existing fields unchanged
  custody   CustodyType @default(CUSTODIAL)
}
```

No other schema changes. Self-custody wallets use the same Wallet, Transaction, LedgerEntry, and DepositWatch models.

## Frontend Module: selfCustodyStore

Zustand store at `frontend/tg-mini-app/src/stores/selfCustody.ts`.

### State & methods

| Field/Method | Type | Description |
|---|---|---|
| `hasSelfCustody` | boolean | SC wallet exists in localStorage |
| `isUnlocked` | boolean | Seed decrypted, key in memory |
| `address` | string or null | Derived TRON address |
| `unlock(pin)` | (pin: string) => boolean | Decrypt seed, derive key, hold in memory |
| `lock()` | () => void | Clear key from memory |
| `generateWallet()` | () => string[] | Generate 24-word BIP39 mnemonic |
| `importWallet(mnemonic)` | (words: string[]) => void | Import existing seed |
| `sign(unsignedTx)` | (tx: any) => any | Sign with TronWeb locally |
| `exportMnemonic(pin)` | (pin: string) => string[] | Show seed after PIN verification |
| `wipe(seedWords)` | (words: string[]) => void | Delete after seed confirmation |

### Encryption

```
PIN (6 digits) → PBKDF2(100k iterations, random salt) → AES-256-GCM key
mnemonic + key → encrypted blob → localStorage("rw_sc_seed")
random salt → localStorage("rw_sc_salt")
```

### Auto-lock

- `visibilitychange` → lock after 30 seconds
- `pagehide` / `beforeunload` → immediate lock
- On return → PIN required to unlock

### PIN brute-force protection

- 5 failed attempts → 5 minute lockout
- Exponential backoff on subsequent failures
- PIN is 6 digits (1M combinations + PBKDF2 = impractical to brute-force)

## User Flows

### 1. Create self-custody wallet

1. User selects "Свой ключ" on WalletSetup screen
2. Mandatory "About Security" screen — user must confirm reading
3. Frontend generates 24-word BIP39 mnemonic via TronWeb
4. SeedCreate screen shows 24 words
5. SeedVerify screen — user selects 3 random words in order
6. PinPad — create 6-digit PIN
7. Frontend encrypts seed with PIN, stores in localStorage
8. Frontend derives TRON address from seed
9. `POST /wallet/register-address { network: "TRON_USDT", address, custody: "SELF_CUSTODY" }`
10. Backend creates Wallet (no vaultKeyName) + DepositWatch
11. Navigate to Dashboard

### 2. Regular transfer (self-custody, direct broadcast)

1. User enters recipient address + amount
2. PIN prompt → decrypt seed → key in memory
3. TronWeb.transactionBuilder builds unsigned USDT transfer tx
4. Confirmation screen shows `to` address and `amount` from the tx
5. TronWeb.trx.sign(tx, privateKey) → signed tx
6. TronWeb.trx.sendRawTransaction(signed) → direct broadcast to TRON network
7. `POST /wallet/notify-tx { txHash, network, amount, recipient }` — UX hint only
8. Backend creates Transaction(PENDING). Source of truth is on-chain confirmation via DepositWatch polling (server does NOT trust notify-tx)

### 3. P2C / QR payment (self-custody, server relay)

1. User scans QR → `POST /payment/preview` (existing flow)
2. Backend creates PaymentOrder, matches counterparty
3. `POST /wallet/build-tx` → backend returns unsigned tx (hex)
4. Frontend shows confirmation: to, amount from unsigned tx
5. PIN prompt → sign locally
6. `POST /wallet/relay { signedTx, paymentId }`
7. Backend verifies `from` in signed tx === user's wallet address
8. Backend broadcasts, updates ledger, notifies counterparty

## New Backend Endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/wallet/register-address` | POST | Register self-custody address (creates Wallet + DepositWatch) |
| `/wallet/build-tx` | POST | Build unsigned USDT transfer tx for relay |
| `/wallet/relay` | POST | Accept signed tx, verify sender, broadcast, update ledger |
| `/wallet/notify-tx` | POST | UX hint from frontend after direct broadcast (not trusted) |

### Endpoint security

- `register-address`: validate TRON address format, limit 1 SC wallet per user per network, rate limited
- `build-tx`: verify Wallet.custody === SELF_CUSTODY, check on-chain balance
- `relay`: verify `from` in signed tx matches user's registered wallet address. Reject otherwise
- `notify-tx`: creates Transaction(PENDING) only. No ledger changes. Real status via on-chain polling

## New Frontend Screens

| Screen | Route | Purpose |
|---|---|---|
| WalletSetup | `/wallet/setup` | Choose custody type |
| SecurityInfo | `/wallet/security-info` | Mandatory security disclaimer (must confirm) |
| SeedCreate | `/wallet/seed-create` | Display 24-word mnemonic |
| SeedVerify | `/wallet/seed-verify` | Verify 3 random words |
| SeedImport | `/wallet/seed-import` | Import existing mnemonic |
| SeedBackup | `/wallet/seed-backup` | Export seed from Profile (with warning) |

### Changes to existing screens

- **Onboarding**: after PIN → WalletSetup (one extra step)
- **Transfer**: branch for SC — local sign + direct broadcast
- **Pay (QR)**: add "Sign transaction" step (PIN → local sign → relay)
- **Profile**: new Settings item "Seed-фраза" → SeedBackup

## Security

### Threat model

| Threat | Mitigation |
|---|---|
| XSS steals seed from memory | CSP strict, no inline scripts. Auto-lock on minimize. Seed in memory only after PIN |
| localStorage accessible to other scripts | AES-256-GCM encryption. Without PIN the blob is useless |
| PIN brute-force (6 digits = 1M combinations) | PBKDF2 100k iterations (~300ms/attempt on mobile). 5 failures → 5min lockout, exponential |
| Device loss | Seed phrase is only backup. Warning at creation + in profile |
| User didn't save seed | Mandatory 3-word verification at creation. Reminder after 24h |
| Relay tx injection (tampered unsigned tx) | Frontend displays `to` and `amount` from tx before signing. User confirms |

### MVP limitations (disclosed to user)

- localStorage is less secure than native Secure Enclave
- No biometric auth in TMA (PIN only)
- Clearing browser/Telegram data = seed lost (if not backed up)
- "About Security" screen explains these limitations

### Out of scope (not in MVP)

- Multi-sig
- Hardware wallet support
- Social recovery
- IndexedDB encryption
- TON / EVM chains
