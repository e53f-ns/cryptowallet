# RightWallet — Self-Custody Roadmap

## Phase 1: TRON USDT Self-Custody in TMA (DONE)

- Hybrid custody model (custodial + self-custody)
- BIP39 24-word mnemonic generation via TronWeb
- AES-256-GCM encryption with PIN-derived key (PBKDF2, 100k iterations)
- On-chain USDT transfer: build -> sign -> broadcast (client-side)
- P2C relay: build-tx -> sign locally -> relay via server
- Auto-lock (30s visibility, immediate on unload)
- PIN lockout (5 failures, exponential backoff)
- Seed backup/import, wipe with seed confirmation
- DepositWatch integration for incoming tx detection

## Phase 2: TON Self-Custody

- TON wallet key derivation: `m/44'/607'/0'/0/0`
- tonweb or @ton/ton library for signing
- Jetton (USDT on TON) transfer support
- TON Connect 2.0 compatibility
- Unified wallet UI (TRON + TON tabs)

## Phase 3: EVM Chains (Ethereum, BSC, Polygon)

- ethers.js / viem for key derivation and signing
- Standard BIP44 path: `m/44'/60'/0'/0/0`
- ERC-20 USDT/USDC transfer
- Gas estimation and fee display
- Multi-chain address display in profile
- Network selector in transfer flow

## Phase 4: Flutter Native App with Secure Storage

- Migrate from TMA to Flutter (iOS + Android)
- iOS Keychain / Android Keystore for encrypted seed
- Biometric authentication (Face ID, fingerprint)
- Secure Enclave for key operations (iOS)
- StrongBox Keymaster (Android)
- Offline signing capability
- Push notifications for incoming deposits

## Phase 5: Hardware Wallet Support

- Ledger via WebUSB / Bluetooth
- Transaction signing on hardware device
- Multi-sig support (2-of-3)
- Social recovery via Shamir's Secret Sharing
- Wallet Connect v2 protocol support
