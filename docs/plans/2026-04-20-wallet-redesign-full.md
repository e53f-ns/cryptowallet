# RightWallet Full Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Transform RightWallet into a production-ready USDT wallet with real blockchain integration (TRON TRC-20), internal P2P transfers, premium UI/UX, and security hardening.

**Architecture:** Four parallel workstreams: (1) Frontend redesign with premium dark theme, glassmorphism, smooth animations; (2) TRON blockchain integration via TronWeb for deposit monitoring and withdrawal execution; (3) P2P internal transfer system using existing ledger; (4) Security layer with rate limiting, input sanitization, PIN brute-force protection, and CSP headers.

**Tech Stack:** React + Zustand (frontend), NestJS + Prisma + PostgreSQL (API), TronWeb (blockchain), Redis (caching/rate-limiting), HashiCorp Vault (key management).

---

## Workstream A: Frontend Premium Redesign

### Task A1: Design System Upgrade — CSS Variables & Base Styles

**Files:**
- Modify: `frontend/tg-mini-app/src/styles/global.css`

**Step 1: Update CSS variables for premium dark theme**

Add to `:root` in `global.css` — enhanced color palette with glassmorphism support:

```css
:root {
  /* Enhanced palette */
  --bg-gradient: linear-gradient(180deg, #0A0A12 0%, #0D0D18 50%, #0A0A0F 100%);
  --glass: rgba(255, 255, 255, 0.04);
  --glass-border: rgba(255, 255, 255, 0.08);
  --glass-hover: rgba(255, 255, 255, 0.07);
  --accent-gradient: linear-gradient(135deg, #4F7DF9 0%, #3B6BF8 50%, #2952D9 100%);
  --card-bg: rgba(19, 19, 26, 0.85);
  --shimmer: linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.04) 50%, transparent 100%);
}
```

**Step 2: Add glassmorphism card styles**

```css
.card-glass {
  background: var(--card-bg);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-card);
  padding: 20px;
}
```

**Step 3: Add smooth page transition animations**

```css
@keyframes slideUp {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

.page > * {
  animation: slideUp 0.3s ease forwards;
}
```

**Step 4: Verify in browser**

Run: Open `http://localhost:5173` — check that existing pages still render correctly with new base styles.

**Step 5: Commit**
```bash
git add frontend/tg-mini-app/src/styles/global.css
git commit -m "feat(ui): upgrade design system with glassmorphism and premium dark theme"
```

---

### Task A2: Dashboard Redesign — Premium Balance Card & Actions

**Files:**
- Modify: `frontend/tg-mini-app/src/pages/Dashboard.tsx`
- Modify: `frontend/tg-mini-app/src/styles/global.css`

**Step 1: Redesign balance card with animated gradient border**

In `Dashboard.tsx`, update the balance card section to use a premium gradient mesh with animated border glow:

```tsx
<div className="balance-card balance-card-premium fade-in-up">
  <div className="balance-card-mesh" />
  <div className="balance-label">
    <span className="balance-dot" />
    USDT WALLET
  </div>
  <div className="balance-row">
    <div>
      {balanceHidden ? (
        <div className="balance-amount">****</div>
      ) : (
        <div className="balance-amount">
          <span className="balance-integer">{Math.floor(animatedUsdt).toLocaleString('en-US')}</span>
          <span className="balance-decimal">.{(animatedUsdt % 1).toFixed(2).slice(2)}</span>
          <span className="balance-currency">USDT</span>
        </div>
      )}
      <div className="balance-fiat">
        {balanceHidden ? '****** RUB' : `~ ${Math.round(rubleAmount).toLocaleString('ru-RU')} RUB`}
      </div>
    </div>
    <button className="balance-hide-btn" onClick={() => { haptic(); setBalanceHidden(h => !h); }}>
      {/* eye icon SVG */}
    </button>
  </div>
</div>
```

**Step 2: Redesign action buttons as a 2x2 grid with icons**

Replace the 4-button row with a premium 2x2 grid:

```tsx
<div className="actions-grid-2x2 fade-in-up">
  {actions.map((action, i) => (
    <button
      key={i}
      className={`action-card${action.primary ? ' action-card-primary' : ''}`}
      onClick={() => { haptic(); navigate(action.path); }}
    >
      <span className="action-card-icon">{action.icon}</span>
      <span className="action-card-label">{action.label}</span>
    </button>
  ))}
</div>
```

**Step 3: Add CSS for new grid layout and card styles to `global.css`**

```css
.actions-grid-2x2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin: 20px 0;
}
.action-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 20px 12px;
  background: var(--card-bg);
  backdrop-filter: blur(20px);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-card);
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  transition: all var(--transition);
}
.action-card:active {
  transform: scale(0.96);
  background: var(--glass-hover);
}
.action-card-primary {
  background: var(--accent-gradient);
  border-color: transparent;
  color: #fff;
}
.action-card-icon {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255,255,255,0.08);
}
.action-card-primary .action-card-icon {
  background: rgba(255,255,255,0.2);
}
```

**Step 4: Verify — open Dashboard, check balance card and action grid render**

**Step 5: Commit**
```bash
git add frontend/tg-mini-app/src/pages/Dashboard.tsx frontend/tg-mini-app/src/styles/global.css
git commit -m "feat(ui): premium dashboard with glassmorphism balance card and 2x2 action grid"
```

---

### Task A3: Bottom Navigation Redesign

**Files:**
- Modify: `frontend/tg-mini-app/src/components/Layout.tsx`
- Modify: `frontend/tg-mini-app/src/styles/global.css`

**Step 1: Read current Layout.tsx**

Read: `frontend/tg-mini-app/src/components/Layout.tsx`

**Step 2: Update nav to floating pill design with active indicator**

The nav should be a floating capsule with blur background, active item gets a pill highlight.

**Step 3: Add CSS**

```css
.bottom-nav {
  position: fixed;
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  width: calc(100% - 32px);
  max-width: 398px;
  background: rgba(19, 19, 26, 0.92);
  backdrop-filter: blur(24px);
  border: 1px solid var(--glass-border);
  border-radius: 24px;
  display: flex;
  padding: 6px;
  z-index: 100;
}
.nav-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 0;
  border-radius: 20px;
  color: var(--text-2);
  font-size: 10px;
  font-weight: 500;
  transition: all 0.2s ease;
  background: transparent;
  border: none;
}
.nav-item.active {
  color: var(--primary);
  background: rgba(59, 107, 248, 0.12);
}
.nav-qr {
  background: var(--accent-gradient);
  color: #fff;
  border-radius: 16px;
  margin: -8px 4px;
  padding: 14px 0;
  box-shadow: var(--shadow-primary);
}
```

**Step 4: Verify nav renders correctly and active states work**

**Step 5: Commit**
```bash
git add frontend/tg-mini-app/src/components/Layout.tsx frontend/tg-mini-app/src/styles/global.css
git commit -m "feat(ui): floating pill bottom nav with glassmorphism"
```

---

### Task A4: Profile Page Fix & Redesign

**Files:**
- Modify: `frontend/tg-mini-app/src/pages/Profile.tsx`

**Step 1: Already fixed** — `kyc.level` `.toLowerCase()` crash (done in this session).

**Step 2: Redesign profile header with gradient avatar ring**

```tsx
<div className="profile-hero">
  <div className="avatar-ring">
    <Avatar name={name} size="xl" />
  </div>
  <div className="profile-name">{name}</div>
  {username && <div className="profile-username">{username}</div>}
  <Badge variant={info.variant}>{info.label}</Badge>
</div>
```

**Step 3: Add profile hero CSS**

```css
.profile-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 0 24px;
}
.avatar-ring {
  padding: 3px;
  border-radius: 50%;
  background: var(--accent-gradient);
}
```

**Step 4: Convert settings list to card-glass style**

**Step 5: Commit**
```bash
git add frontend/tg-mini-app/src/pages/Profile.tsx frontend/tg-mini-app/src/styles/global.css
git commit -m "fix(profile): fix kyc level crash, redesign with gradient avatar ring"
```

---

## Workstream B: TRON Blockchain Integration

### Task B1: Install TronWeb & Create Blockchain Service

**Files:**
- Create: `apps/api/src/blockchain/tron.service.ts`
- Create: `apps/api/src/blockchain/blockchain.module.ts`

**Step 1: Install TronWeb**

Run: `cd apps/api && npm install tronweb@6`

**Step 2: Create TronService**

```typescript
// apps/api/src/blockchain/tron.service.ts
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { TronWeb } from 'tronweb';

@Injectable()
export class TronService implements OnModuleInit {
  private readonly logger = new Logger(TronService.name);
  private tronWeb: TronWeb;

  async onModuleInit() {
    this.tronWeb = new TronWeb({
      fullHost: process.env.TRON_FULL_HOST || 'https://api.trongrid.io',
      headers: { 'TRON-PRO-API-KEY': process.env.TRONGRID_API_KEY || '' },
    });
    this.logger.log('TronWeb initialized');
  }

  // Derive TRON address from public key (real derivation)
  deriveAddress(publicKeyHex: string): string {
    return TronWeb.address.fromHex(
      TronWeb.utils.crypto.getAddressFromPriKey(publicKeyHex)
    );
  }

  // Check USDT (TRC-20) balance for an address
  async getUsdtBalance(address: string): Promise<number> {
    const USDT_CONTRACT = process.env.TRON_USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const contract = await this.tronWeb.contract().at(USDT_CONTRACT);
    const balance = await contract.methods.balanceOf(address).call();
    return Number(balance) / 1e6; // USDT has 6 decimals
  }

  // Get TRC-20 transfer events for an address since a block
  async getUsdtTransfers(address: string, sinceBlock: number, limit = 50): Promise<Array<{
    txHash: string;
    from: string;
    to: string;
    amount: number;
    blockNumber: number;
    timestamp: number;
  }>> {
    const USDT_CONTRACT = process.env.TRON_USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const events = await this.tronWeb.getEventResult(USDT_CONTRACT, {
      eventName: 'Transfer',
      sinceTimestamp: 0,
      blockNumber: sinceBlock,
      size: limit,
      filters: { to: TronWeb.address.toHex(address) },
    });

    return (events || []).map((e: any) => ({
      txHash: e.transaction,
      from: TronWeb.address.fromHex(e.result.from),
      to: TronWeb.address.fromHex(e.result.to),
      amount: Number(e.result.value) / 1e6,
      blockNumber: e.block,
      timestamp: e.timestamp,
    }));
  }

  // Get current block number
  async getCurrentBlock(): Promise<number> {
    const block = await this.tronWeb.trx.getCurrentBlock();
    return block.block_header.raw_data.number;
  }

  // Broadcast a signed transaction
  async broadcastTransaction(signedTxHex: string): Promise<{ txHash: string; success: boolean }> {
    const result = await this.tronWeb.trx.sendRawTransaction(signedTxHex);
    return {
      txHash: result.txid || result.transaction?.txID || '',
      success: result.result === true,
    };
  }

  // Build unsigned TRC-20 transfer transaction
  async buildUsdtTransfer(from: string, to: string, amount: number): Promise<any> {
    const USDT_CONTRACT = process.env.TRON_USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const amountSun = Math.round(amount * 1e6);

    const { transaction } = await this.tronWeb.transactionBuilder.triggerSmartContract(
      USDT_CONTRACT,
      'transfer(address,uint256)',
      { feeLimit: 30_000_000 }, // 30 TRX fee limit
      [
        { type: 'address', value: to },
        { type: 'uint256', value: amountSun },
      ],
      from,
    );

    return transaction;
  }

  // Verify a transaction is confirmed
  async getTransactionInfo(txHash: string): Promise<{
    confirmed: boolean;
    blockNumber: number;
    receipt: any;
  } | null> {
    try {
      const info = await this.tronWeb.trx.getTransactionInfo(txHash);
      if (!info || !info.blockNumber) return null;
      return {
        confirmed: true,
        blockNumber: info.blockNumber,
        receipt: info.receipt,
      };
    } catch {
      return null;
    }
  }
}
```

**Step 3: Create BlockchainModule**

```typescript
// apps/api/src/blockchain/blockchain.module.ts
import { Module } from '@nestjs/common';
import { TronService } from './tron.service';

@Module({
  providers: [TronService],
  exports: [TronService],
})
export class BlockchainModule {}
```

**Step 4: Commit**
```bash
git add apps/api/src/blockchain/
git commit -m "feat(blockchain): add TronService with TronWeb for USDT TRC-20 operations"
```

---

### Task B2: Deposit Watcher — Cron-Based Blockchain Monitor

**Files:**
- Create: `apps/api/src/blockchain/deposit-watcher.service.ts`
- Modify: `apps/api/src/blockchain/blockchain.module.ts`

**Step 1: Create deposit watcher that polls TRON for incoming USDT**

```typescript
// apps/api/src/blockchain/deposit-watcher.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma.service';
import { TronService } from './tron.service';
import { LedgerService } from '../wallet/ledger.service';

@Injectable()
export class DepositWatcherService {
  private readonly logger = new Logger(DepositWatcherService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tron: TronService,
    private readonly ledger: LedgerService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async checkDeposits() {
    if (this.running) return;
    this.running = true;

    try {
      const watches = await this.prisma.depositWatch.findMany({
        where: { isActive: true, network: 'TRON_USDT' },
        take: 50,
      });

      for (const watch of watches) {
        try {
          await this.checkAddress(watch);
        } catch (err) {
          this.logger.error(`Failed to check ${watch.address}: ${(err as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async checkAddress(watch: any) {
    const transfers = await this.tron.getUsdtTransfers(
      watch.address,
      Number(watch.lastBlockNum),
    );

    if (transfers.length === 0) {
      // Update lastCheckedAt even if no new transfers
      await this.prisma.depositWatch.update({
        where: { id: watch.id },
        data: { lastCheckedAt: new Date() },
      });
      return;
    }

    for (const tx of transfers) {
      const reference = `deposit:${tx.txHash}`;

      // Credit via ledger (idempotent — duplicate txHash is ignored)
      const result = await this.ledger.credit({
        userId: watch.userId,
        walletId: watch.walletId,
        amount: tx.amount,
        reference,
        txHash: tx.txHash,
        metadata: {
          from: tx.from,
          blockNumber: tx.blockNumber,
          timestamp: tx.timestamp,
          network: 'TRON_USDT',
        },
      });

      if (!result.isDuplicate) {
        // Create transaction record
        await this.prisma.transaction.create({
          data: {
            userId: watch.userId,
            type: 'DEPOSIT',
            status: 'COMPLETED',
            network: 'TRON_USDT',
            amount: tx.amount,
            txHash: tx.txHash,
            metadata: { from: tx.from, blockNumber: tx.blockNumber },
          },
        });

        this.logger.log(`Deposit: ${tx.amount} USDT from ${tx.from} → ${watch.address} (tx: ${tx.txHash})`);
      }
    }

    // Update last checked block
    const maxBlock = Math.max(...transfers.map(t => t.blockNumber));
    await this.prisma.depositWatch.update({
      where: { id: watch.id },
      data: {
        lastBlockNum: BigInt(maxBlock),
        lastCheckedAt: new Date(),
      },
    });
  }
}
```

**Step 2: Register in BlockchainModule, import ScheduleModule and LedgerService**

**Step 3: Add env vars to `.env.example`:**
```
TRON_FULL_HOST=https://api.trongrid.io
TRONGRID_API_KEY=
TRON_USDT_CONTRACT=TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t
```

**Step 4: Commit**
```bash
git add apps/api/src/blockchain/ apps/api/.env.example
git commit -m "feat(blockchain): deposit watcher cron for TRON USDT incoming transfers"
```

---

### Task B3: Withdrawal Execution — Sign via Vault & Broadcast

**Files:**
- Modify: `apps/api/src/withdrawal/withdrawal.service.ts`

**Step 1: Read current withdrawal service**

Read: `apps/api/src/withdrawal/withdrawal.service.ts`

**Step 2: Add blockchain execution to the withdrawal confirm flow**

After PIN verification and ledger debit, build the unsigned transaction via TronService, sign via VaultService, and broadcast:

```typescript
// In withdrawal.service.ts confirm method, after ledger.debit:
const unsignedTx = await this.tron.buildUsdtTransfer(
  fromWallet.address,
  withdrawal.recipient,
  cryptoAmount,
);

// Sign via Vault (private key never in app memory)
const txHash = Buffer.from(JSON.stringify(unsignedTx)).toString('hex');
// Vault: hash → sign → get signature
const { signature } = await this.vault.signTransaction(
  fromWallet.metadata?.vaultKeyName,
  txHash,
);

// Broadcast
const result = await this.tron.broadcastTransaction(signedTx);

// Update transaction with txHash
await this.prisma.transaction.update({
  where: { id: withdrawal.transactionId },
  data: { txHash: result.txHash, status: 'PROCESSING' },
});
```

**Step 3: Add TronService to withdrawal module imports**

**Step 4: Commit**
```bash
git add apps/api/src/withdrawal/
git commit -m "feat(withdrawal): execute TRON USDT withdrawals via Vault signing + TronWeb broadcast"
```

---

### Task B4: Real Exchange Rates — Binance/Bybit API

**Files:**
- Modify: `apps/api/src/payment/rate.service.ts`

**Step 1: Read current rate service**

Read: `apps/api/src/payment/rate.service.ts`

**Step 2: Replace hardcoded rate with real Binance P2P/spot rate**

```typescript
async function fetchBinanceRate(): Promise<number> {
  const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=USDTRUB');
  if (!res.ok) throw new Error(`Binance API: ${res.status}`);
  const data = await res.json();
  return parseFloat(data.price);
}
```

Cache rate in Redis for 30 seconds, fallback to previous rate if API fails.

**Step 3: Update Dashboard.tsx to fetch rate from API instead of hardcoded `EXCHANGE_RATE = 92.5`**

Add to wallet store:
```typescript
rate: number;
fetchRate: () => Promise<void>;
```

**Step 4: Commit**
```bash
git add apps/api/src/payment/rate.service.ts frontend/tg-mini-app/src/stores/wallet.ts frontend/tg-mini-app/src/pages/Dashboard.tsx
git commit -m "feat(rates): live USDT/RUB exchange rate from Binance API"
```

---

## Workstream C: P2P Internal Transfers

### Task C1: Transfer API — Controller & Service

**Files:**
- Create: `apps/api/src/transfer/transfer.controller.ts`
- Create: `apps/api/src/transfer/transfer.service.ts`
- Create: `apps/api/src/transfer/transfer.module.ts`
- Modify: `apps/api/src/app.module.ts`

**Step 1: Create TransferService**

```typescript
// apps/api/src/transfer/transfer.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { LedgerService } from '../wallet/ledger.service';

@Injectable()
export class TransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  async preview(senderId: string, params: { recipientUsername: string; amount: number; network: string }) {
    const { recipientUsername, amount, network } = params;
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    // Find recipient by Telegram username
    const recipient = await this.prisma.user.findFirst({
      where: { telegramId: { not: null } },
      // Username lookup requires a metadata field or separate table
      // For now: use telegramId directly
    });

    // Find sender's wallet
    const senderWallet = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId: senderId, network: network as any } },
    });
    if (!senderWallet) throw new BadRequestException('Wallet not found');

    const balance = await this.ledger.getBalance(senderId, senderWallet.id);
    if (balance < amount) throw new BadRequestException('Insufficient balance');

    return {
      senderId,
      recipientId: recipient?.id,
      amount,
      network,
      fee: 0, // Internal transfers are free
      total: amount,
    };
  }

  async execute(senderId: string, params: {
    recipientId: string;
    amount: number;
    network: string;
    idempotencyKey: string;
  }) {
    const { recipientId, amount, network, idempotencyKey } = params;

    if (senderId === recipientId) throw new BadRequestException('Cannot transfer to yourself');

    const senderWallet = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId: senderId, network: network as any } },
    });
    const recipientWallet = await this.prisma.wallet.findUnique({
      where: { userId_network: { userId: recipientId, network: network as any } },
    });

    if (!senderWallet || !recipientWallet) throw new NotFoundException('Wallet not found');

    const reference = `transfer:${idempotencyKey}`;

    // Debit sender
    await this.ledger.debit({
      userId: senderId,
      walletId: senderWallet.id,
      amount,
      reference: `${reference}:debit`,
    });

    // Credit recipient
    await this.ledger.credit({
      userId: recipientId,
      walletId: recipientWallet.id,
      amount,
      reference: `${reference}:credit`,
    });

    // Create transaction records for both users
    const txData = {
      type: 'PAYMENT_QR' as const,
      status: 'COMPLETED' as const,
      network: network as any,
      amount,
    };

    await this.prisma.transaction.createMany({
      data: [
        { ...txData, userId: senderId, recipient: recipientId, metadata: { direction: 'OUT', type: 'P2P' } },
        { ...txData, userId: recipientId, recipient: senderId, metadata: { direction: 'IN', type: 'P2P' } },
      ],
    });

    return { success: true, amount, network };
  }
}
```

**Step 2: Create TransferController**

```typescript
// apps/api/src/transfer/transfer.controller.ts
import { Controller, Post, Body, UseGuards, Request, Headers } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TransferService } from './transfer.service';

@Controller('transfer')
@UseGuards(JwtAuthGuard)
export class TransferController {
  constructor(private readonly transferService: TransferService) {}

  @Post('preview')
  async preview(@Request() req: any, @Body() body: { recipientUsername: string; amount: number; network: string }) {
    return this.transferService.preview(req.user.id, body);
  }

  @Post('execute')
  async execute(
    @Request() req: any,
    @Body() body: { recipientId: string; amount: number; network: string },
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    return this.transferService.execute(req.user.id, {
      ...body,
      idempotencyKey: idempotencyKey || `${req.user.id}:${Date.now()}`,
    });
  }
}
```

**Step 3: Create TransferModule and register in AppModule**

**Step 4: Commit**
```bash
git add apps/api/src/transfer/
git commit -m "feat(transfer): P2P internal transfer API with ledger debit/credit"
```

---

### Task C2: Transfer UI — Send Page

**Files:**
- Create: `frontend/tg-mini-app/src/pages/Transfer.tsx`
- Modify: `frontend/tg-mini-app/src/App.tsx`

**Step 1: Create Transfer page with recipient search + amount input**

Flow: Enter username → search → enter amount → preview → PIN → success

```tsx
// frontend/tg-mini-app/src/pages/Transfer.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import Button from '../components/Button';
import PinPad from '../components/PinPad';
import { toast } from '../stores/toast';

type Step = 'form' | 'preview' | 'pin' | 'processing' | 'success' | 'error';

export default function Transfer() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('form');
  const [username, setUsername] = useState('');
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState('');

  async function handlePreview() { /* ... */ }
  async function handlePinSuccess(pin: string) { /* ... */ }

  // Similar pattern to Withdraw.tsx step machine
  return (
    <div className="page">
      {step === 'form' && (
        <div>
          <div className="page-header">
            <h1 className="page-title">Перевод</h1>
          </div>
          <div className="field-wrap">
            <label className="field-label">Получатель</label>
            <input className="field-input" value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="@username" />
          </div>
          <div className="field-wrap">
            <label className="field-label">Сумма USDT</label>
            <input type="number" className="amount-input"
              value={amount} onChange={e => setAmount(e.target.value)}
              placeholder="0.00" />
          </div>
          <Button onClick={handlePreview}>Далее</Button>
        </div>
      )}
      {/* preview, pin, processing, success, error — same pattern as Withdraw.tsx */}
    </div>
  );
}
```

**Step 2: Add route in App.tsx**
```tsx
<Route path="/transfer" element={<Transfer />} />
```

**Step 3: Add "Перевод" action to Dashboard quick actions**

**Step 4: Commit**
```bash
git add frontend/tg-mini-app/src/pages/Transfer.tsx frontend/tg-mini-app/src/App.tsx frontend/tg-mini-app/src/pages/Dashboard.tsx
git commit -m "feat(transfer): P2P transfer UI with recipient search and PIN confirmation"
```

---

## Workstream D: Security Hardening

### Task D1: Rate Limiting — Per-User & Per-IP

**Files:**
- Create: `apps/api/src/common/guards/rate-limit.guard.ts`
- Modify: `apps/api/src/main.ts`

**Step 1: Create Redis-backed rate limiter**

```typescript
// apps/api/src/common/guards/rate-limit.guard.ts
import { Injectable, CanActivate, ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { RedisService } from '../redis.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const userId = req.user?.id || req.ip;
    const key = `rate:${userId}:${req.path}`;

    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 60);

    const limit = this.getLimit(req.path);
    if (count > limit) {
      throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private getLimit(path: string): number {
    if (path.includes('/auth/')) return 10;      // 10 auth attempts/min
    if (path.includes('/payment/')) return 20;   // 20 payments/min
    if (path.includes('/withdrawal/')) return 5;  // 5 withdrawals/min
    if (path.includes('/transfer/')) return 15;   // 15 transfers/min
    return 60;                                    // default 60/min
  }
}
```

**Step 2: Apply globally via APP_GUARD in AppModule**

**Step 3: Commit**
```bash
git add apps/api/src/common/guards/rate-limit.guard.ts
git commit -m "feat(security): Redis-backed per-user rate limiting"
```

---

### Task D2: PIN Brute-Force Protection

**Files:**
- Modify: `apps/api/src/auth/auth.service.ts` (PIN verification)

**Step 1: Read current PIN verification logic**

**Step 2: Add exponential backoff + account lockout**

```typescript
async verifyPin(userId: string, pin: string): Promise<boolean> {
  const user = await this.prisma.user.findUnique({ where: { id: userId } });

  // Check if locked
  if (user.pinLockedAt) {
    const lockDuration = Math.pow(2, Math.min(user.pinAttempts - 3, 10)) * 60_000; // exponential
    const unlockAt = new Date(user.pinLockedAt.getTime() + lockDuration);
    if (new Date() < unlockAt) {
      const remaining = Math.ceil((unlockAt.getTime() - Date.now()) / 1000);
      throw new ForbiddenException(`PIN locked. Try again in ${remaining}s`);
    }
    // Unlock expired — reset lock
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinLockedAt: null },
    });
  }

  const valid = await this.hashAndCompare(pin, user.pinHash, user.pinSalt);

  if (!valid) {
    const attempts = user.pinAttempts + 1;
    const update: any = { pinAttempts: attempts };
    if (attempts >= 3) {
      update.pinLockedAt = new Date();
    }
    await this.prisma.user.update({ where: { id: userId }, data: update });
    throw new ForbiddenException(`Wrong PIN (${attempts}/3)`);
  }

  // Reset on success
  if (user.pinAttempts > 0) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinAttempts: 0, pinLockedAt: null },
    });
  }

  return true;
}
```

**Step 3: Commit**
```bash
git add apps/api/src/auth/auth.service.ts
git commit -m "feat(security): PIN brute-force protection with exponential backoff"
```

---

### Task D3: Input Validation & CSP Headers

**Files:**
- Modify: `apps/api/src/main.ts`
- Modify: `apps/api/src/payment/payment.controller.ts`

**Step 1: Add Helmet for CSP headers**

```bash
cd apps/api && npm install helmet
```

```typescript
// In main.ts
import helmet from 'helmet';
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'", '*.ngrok-free.app', '*.ngrok.io'],
    },
  },
}));
```

**Step 2: Add class-validator DTOs for all payment/transfer endpoints**

```bash
cd apps/api && npm install class-validator class-transformer
```

```typescript
// apps/api/src/transfer/transfer.dto.ts
import { IsString, IsNumber, Min, Max, IsIn } from 'class-validator';

export class TransferPreviewDto {
  @IsString()
  recipientUsername: string;

  @IsNumber()
  @Min(0.01)
  @Max(1_000_000)
  amount: number;

  @IsIn(['TRON_USDT', 'TON'])
  network: string;
}
```

**Step 3: Enable ValidationPipe globally in main.ts**

```typescript
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
}));
```

**Step 4: Commit**
```bash
git add apps/api/src/main.ts apps/api/src/transfer/transfer.dto.ts
git commit -m "feat(security): Helmet CSP headers, class-validator DTOs, global ValidationPipe"
```

---

### Task D4: Address Validation — Prevent Sending to Invalid Addresses

**Files:**
- Modify: `apps/api/src/withdrawal/withdrawal.service.ts`

**Step 1: Add TRON address validation**

```typescript
function isValidTronAddress(address: string): boolean {
  return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
}
```

**Step 2: Validate in withdrawal preview before creating the withdrawal record**

**Step 3: Commit**
```bash
git add apps/api/src/withdrawal/withdrawal.service.ts
git commit -m "feat(security): TRON address format validation on withdrawal"
```

---

## Summary — Execution Order

| # | Task | Workstream | Dependencies |
|---|------|-----------|-------------|
| 1 | A1 | Design System CSS | None |
| 2 | A2 | Dashboard Redesign | A1 |
| 3 | A3 | Bottom Nav Redesign | A1 |
| 4 | A4 | Profile Fix & Redesign | A1 |
| 5 | B1 | TronService | None |
| 6 | B2 | Deposit Watcher | B1 |
| 7 | B3 | Withdrawal Execution | B1 |
| 8 | B4 | Exchange Rates | None |
| 9 | C1 | Transfer API | None |
| 10 | C2 | Transfer UI | C1, A1 |
| 11 | D1 | Rate Limiting | None |
| 12 | D2 | PIN Protection | None |
| 13 | D3 | Validation & CSP | None |
| 14 | D4 | Address Validation | None |

**Parallel groups (can run simultaneously):**
- Group 1: A1 → A2, A3, A4 (frontend)
- Group 2: B1 → B2, B3 (blockchain)
- Group 3: B4, C1, D1, D2, D3, D4 (independent)
- Group 4: C2 (after C1 + A1)
