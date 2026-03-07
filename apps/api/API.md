# CryptoWallet API

Base URL: `/api`
Auth: Bearer JWT (unless marked as public)
All responses wrapped in `{ success, data, error }` format.

---

## Auth

### POST /api/auth/telegram
**Public.** Authenticate via Telegram WebApp `initData`.

| Param | Type | In | Required |
|-------|------|-----|----------|
| initData | string | body | yes |

```json
{
  "success": true,
  "data": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ...",
    "user": {
      "id": "uuid",
      "telegramId": "123456",
      "kycStatus": "NONE",
      "hasPin": false,
      "referralCode": "ABC123"
    },
    "isNew": true
  },
  "error": null
}
```

### POST /api/auth/pin/setup
Set PIN code for the user.

| Param | Type | In | Required |
|-------|------|-----|----------|
| pin | string (4 digits) | body | yes |

```json
{
  "success": true,
  "data": { "message": "PIN set" },
  "error": null
}
```

### POST /api/auth/pin/verify
Verify PIN code.

| Param | Type | In | Required |
|-------|------|-----|----------|
| pin | string (4 digits) | body | yes |

```json
{
  "success": true,
  "data": { "valid": true, "attemptsLeft": 5 },
  "error": null
}
```

### POST /api/auth/refresh
**Public.** Refresh access token.

| Param | Type | In | Required |
|-------|------|-----|----------|
| refreshToken | string | body | yes |

```json
{
  "success": true,
  "data": { "accessToken": "eyJ...", "refreshToken": "eyJ..." },
  "error": null
}
```

---

## User

### GET /api/user/profile
Get current user profile.

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "telegramId": "123456",
    "firstName": "Ivan",
    "lastName": "Petrov",
    "username": "ivanp",
    "kycStatus": "NONE",
    "kycLevel": 0,
    "hasPin": false,
    "referralCode": "ABC123",
    "createdAt": "2024-01-01T00:00:00.000Z"
  },
  "error": null
}
```

### PATCH /api/user/profile
Update user profile.

| Param | Type | In | Required |
|-------|------|-----|----------|
| firstName | string | body | no |
| lastName | string | body | no |
| username | string | body | no |

```json
{
  "success": true,
  "data": { "...same as GET /api/user/profile" },
  "error": null
}
```

---

## Wallet

### GET /api/wallet/balance
Get balances for all user wallets.

```json
{
  "success": true,
  "data": {
    "wallets": [
      {
        "network": "TRON_USDT",
        "balance": "100.0000",
        "fiatEquivalent": "9000.00",
        "fiatCurrency": "RUB"
      }
    ],
    "totalFiatEquivalent": "9000.00"
  },
  "error": null
}
```

### GET /api/wallet/deposit/:network
Get deposit address for a given network.

| Param | Type | In | Required |
|-------|------|-----|----------|
| network | `TRON_USDT` \| `TON` | path | yes |

```json
{
  "success": true,
  "data": {
    "network": "TRON_USDT",
    "address": "TXyz...",
    "minAmount": "10",
    "warning": "Отправляйте только USDT по сети TRC-20!"
  },
  "error": null
}
```

### GET /api/wallet/transactions
Get transaction history.

| Param | Type | In | Required |
|-------|------|-----|----------|
| limit | number | query | no (default: 20) |
| offset | number | query | no (default: 0) |
| type | string | query | no |

```json
{
  "success": true,
  "data": {
    "transactions": [
      {
        "id": "uuid",
        "type": "PAYMENT_QR",
        "status": "COMPLETED",
        "network": "TRON_USDT",
        "amount": "10.5000",
        "fiatAmount": "945.00",
        "fiatCurrency": "RUB",
        "exchangeRate": "90.00",
        "fee": "0.1575",
        "recipient": "+7 900 ***-**-00",
        "txHash": null,
        "createdAt": "2024-01-01T00:00:00.000Z"
      }
    ],
    "total": 1,
    "hasMore": false
  },
  "error": null
}
```

### GET /api/wallet/transactions/:id
Get single transaction details.

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "type": "PAYMENT_QR",
    "status": "COMPLETED",
    "network": "TRON_USDT",
    "amount": "10.5000",
    "fiatAmount": "945.00",
    "fiatCurrency": "RUB",
    "exchangeRate": "90.00",
    "fee": "0.1575",
    "txHash": null,
    "recipient": "+7 900 ***-**-00",
    "qrData": "...",
    "metadata": {},
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:05.000Z"
  },
  "error": null
}
```

---

## Rates

### GET /api/rates/usdt-rub
**Public.** Get current USDT/RUB exchange rate (aggregated from Binance, OKX, Bybit).

```json
{
  "success": true,
  "data": {
    "pair": "USDT_RUB",
    "rate": 91.35,
    "rawRate": 90.0,
    "spread": 1.5,
    "sources": [
      { "exchange": "binance", "rate": 89.95 },
      { "exchange": "okx", "rate": 90.10 },
      { "exchange": "bybit", "rate": 89.80 }
    ]
  },
  "error": null
}
```

### GET /api/rates/ton-rub
**Public.** Get current TON/RUB exchange rate.

Same format as above with `"pair": "TON_RUB"`.

---

## Payment (QR)

### POST /api/payment/scan
Parse QR code and return structured data without creating a payment.

| Param | Type | In | Required |
|-------|------|-----|----------|
| qrData | string | body | yes |

```json
{
  "success": true,
  "data": {
    "isValid": true,
    "recipient": "Bank Name / Account",
    "amount": 1000,
    "currency": "RUB",
    "bankName": "Sberbank",
    "purpose": "Payment for services",
    "raw": "https://qr.nspk.ru/..."
  },
  "error": null
}
```

### POST /api/payment/preview
Parse QR code, calculate amounts, lock rate for 30s.

| Param | Type | In | Required |
|-------|------|-----|----------|
| qrData | string | body | yes |
| payNetwork | string | body | yes |

```json
{
  "success": true,
  "data": {
    "paymentId": "uuid",
    "fiatAmount": 1000,
    "fiatCurrency": "RUB",
    "cryptoAmount": "11.1111",
    "cryptoNetwork": "TRON_USDT",
    "rate": "90.00",
    "spread": "1.50%",
    "fee": "0.1667",
    "totalCrypto": "11.1111",
    "recipient": "Name / Account",
    "expiresAt": "2024-01-01T00:00:30.000Z",
    "expiresIn": 30,
    "traceId": "uuid"
  },
  "error": null
}
```

### POST /api/payment/confirm
Verify PIN, create HOLD, enqueue settlement.

| Param | Type | In | Required |
|-------|------|-----|----------|
| paymentId | string | body | yes |
| pin | string | body | yes |
| Idempotency-Key | string | header | yes |

```json
{
  "success": true,
  "data": {
    "paymentId": "uuid",
    "status": "DEBIT_RESERVED",
    "estimatedCompletion": 5,
    "traceId": "uuid"
  },
  "error": null
}
```

### GET /api/payment/:paymentId/status
Get payment status.

```json
{
  "success": true,
  "data": {
    "paymentId": "uuid",
    "status": "COMPLETED",
    "fiatAmount": 1000,
    "cryptoAmount": "11.1111",
    "recipient": "...",
    "settledAt": "2024-01-01T00:00:05.000Z",
    "failureReason": null,
    "txHash": null,
    "traceId": "uuid"
  },
  "error": null
}
```

### SSE /api/payment/:paymentId/events
Real-time payment status updates via Server-Sent Events.

```
data: {"status":"DEBIT_RESERVED","changed":true,"timestamp":"..."}
data: {"status":"COMPLETED","changed":true,"timestamp":"...","settledAt":"..."}
```

---

## Withdrawal

### GET /api/withdrawal/methods
Get available withdrawal methods and limits.

```json
{
  "success": true,
  "data": {
    "available": true,
    "methods": [
      { "type": "SBP", "label": "СБП", "fee": "1%", "minAmount": 500, "estimatedTime": "1-5 мин" },
      { "type": "CARD", "label": "На карту", "fee": "1%", "minAmount": 500, "estimatedTime": "5-30 мин" }
    ],
    "savedMethods": [],
    "limits": { "perTx": 50000, "daily": 100000, "monthly": 500000 },
    "fee": "1%"
  },
  "error": null
}
```

### POST /api/withdrawal/preview
Preview withdrawal: calculate amounts, lock rate.

| Param | Type | In | Required |
|-------|------|-----|----------|
| amount | number (RUB) | body | yes |
| network | string | body | yes |
| method | `{ type, details, bankName? }` | body | yes |

```json
{
  "success": true,
  "data": {
    "withdrawalId": "uuid",
    "fiatAmount": 5000,
    "fee": 50,
    "feePercent": "1%",
    "netAmount": 4950,
    "cryptoAmount": "55.5556",
    "rate": "90.00",
    "network": "TRON_USDT",
    "method": { "type": "SBP", "details": "+7 *** ***-**-00" },
    "estimatedTime": "1-5 мин",
    "expiresIn": 30
  },
  "error": null
}
```

### POST /api/withdrawal/confirm
Confirm withdrawal: PIN + HOLD + enqueue.

| Param | Type | In | Required |
|-------|------|-----|----------|
| withdrawalId | string | body | yes |
| pin | string | body | yes |
| Idempotency-Key | string | header | yes |

```json
{
  "success": true,
  "data": {
    "withdrawalId": "uuid",
    "status": "DEBIT_RESERVED",
    "estimatedTime": "1-5 мин"
  },
  "error": null
}
```

### GET /api/withdrawal/:withdrawalId/status
Get withdrawal status.

```json
{
  "success": true,
  "data": {
    "withdrawalId": "uuid",
    "status": "COMPLETED",
    "fiatAmount": 5000,
    "cryptoAmount": "55.5556",
    "fee": "0.5556",
    "recipient": "+7 *** ***-**-00",
    "method": "SBP",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "completedAt": "2024-01-01T00:05:00.000Z"
  },
  "error": null
}
```

---

## KYC

### POST /api/kyc/init
Initialize KYC verification — returns Sumsub WebSDK access token.

```json
{
  "success": true,
  "data": {
    "accessToken": "sbx:...",
    "applicantId": "...",
    "levelName": "basic-kyc-level"
  },
  "error": null
}
```

### GET /api/kyc/token
Re-issue Sumsub access token for WebSDK (requires KYC to be initialized first).

```json
{
  "success": true,
  "data": {
    "accessToken": "sbx:...",
    "applicantId": "..."
  },
  "error": null
}
```

### GET /api/kyc/status
Get KYC verification status and limits.

```json
{
  "success": true,
  "data": {
    "status": "VERIFIED",
    "level": 1,
    "verifiedAt": "2024-01-01T00:00:00.000Z",
    "rejectReason": null,
    "limits": {
      "perTx": 50000,
      "daily": 150000,
      "monthly": 1000000,
      "dailyCount": 20,
      "label": "Basic KYC"
    }
  },
  "error": null
}
```

### POST /api/kyc/webhook
**Public (server-to-server).** Sumsub webhook handler. Requires `x-payload-digest` header.

---

## Notifications

### GET /api/notifications
Get user notifications.

| Param | Type | In | Required |
|-------|------|-----|----------|
| limit | number | query | no (default: 20) |
| offset | number | query | no (default: 0) |
| unread | boolean | query | no |

```json
{
  "success": true,
  "data": {
    "notifications": [
      {
        "id": "uuid",
        "type": "DEPOSIT",
        "title": "Deposit received",
        "body": "You received 100 USDT",
        "entityId": "tx-uuid",
        "read": false,
        "createdAt": "2024-01-01T00:00:00.000Z"
      }
    ],
    "total": 1,
    "hasMore": false
  },
  "error": null
}
```

### PATCH /api/notifications/read
Mark specific notifications as read (batch).

| Param | Type | In | Required |
|-------|------|-----|----------|
| notificationIds | string[] (UUID) | body | yes |

```json
{
  "success": true,
  "data": { "updated": 3 },
  "error": null
}
```

### POST /api/notifications/read-all
Mark all notifications as read.

```json
{
  "success": true,
  "data": { "updated": 10 },
  "error": null
}
```

### PATCH /api/notifications/:id/read
Mark a single notification as read.

```json
{
  "success": true,
  "data": { "updated": 1 },
  "error": null
}
```

---

## Referral

### GET /api/referral
Get referral info, stats, and share link.

```json
{
  "success": true,
  "data": {
    "referralCode": "ABC123",
    "shareLink": "https://t.me/CryptoWalletBot?start=ref_ABC123",
    "shareText": "...",
    "stats": {
      "total": 5,
      "active": 3,
      "pending": 2,
      "totalBonus": "150.00",
      "bonusCurrency": "RUB"
    },
    "conditions": {
      "bonusPercent": "0.5%",
      "activationPayments": 3,
      "maxBonusPerReferral": 1000,
      "description": "..."
    },
    "referrals": [],
    "isReferred": false
  },
  "error": null
}
```

### POST /api/referral/apply
Apply referral code.

| Param | Type | In | Required |
|-------|------|-----|----------|
| code | string | body | yes |

```json
{
  "success": true,
  "data": { "success": true, "message": "Реферальный код применён!" },
  "error": null
}
```

---

## Webhooks (Server-to-Server)

### POST /api/webhook/bank
Bank payout provider webhook. Requires signature verification.

### POST /api/webhook/kyc
Sumsub KYC webhook.

### GET /api/webhook/settlement/health
Settlement provider health check.

---

## Admin (Admin JWT required)

### GET /api/admin/reconciliation/report
Reconciliation report: on-chain vs ledger vs payouts.

### GET /api/admin/payments
List payments by status.

| Param | Type | In | Required |
|-------|------|-----|----------|
| status | string | query | no |
| limit | number | query | no (default: 50) |
| offset | number | query | no (default: 0) |

### GET /api/admin/payments/manual-review
Get payments requiring manual review.

### GET /api/admin/payments/:id/timeline
Full payment timeline (ledger + status changes + webhooks).

### POST /api/admin/payments/:id/mark-settled
Manually mark payment as settled.

| Param | Type | In | Required |
|-------|------|-----|----------|
| reason | string | body | yes |
| fiatTxId | string | body | no |

### POST /api/admin/payments/:id/reverse
Manually reverse a payment (return funds to user).

| Param | Type | In | Required |
|-------|------|-----|----------|
| reason | string | body | yes |

### GET /api/admin/alerts
Current system alerts (drift, stuck processing, pool low).

### GET /api/admin/stats
System statistics.

### GET /api/admin/audit/:paymentId
Admin action audit log for a payment.

---

## Error Format

All errors follow the unified format:

```json
{
  "success": false,
  "data": null,
  "error": {
    "statusCode": 400,
    "message": ["Невалидный QR-код или сумма"],
    "traceId": "uuid"
  }
}
```

## Transaction Statuses

`RATE_LOCKED` → `DEBIT_RESERVED` → `PROCESSING` → `COMPLETED` | `FAILED` | `CANCELLED` | `EXPIRED`

## KYC Statuses

`NONE` → `PENDING` → `VERIFIED` | `REJECTED` | `ERROR` | `ON_HOLD`
