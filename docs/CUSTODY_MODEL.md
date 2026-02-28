# Custody Model & Blockchain Policies
**Автор:** Max (Dev) + Kate (QA) | **Дата:** 2026-02-28 | **Версия:** 1.0

---

## 1. Custody Model: Custodial (Platform-Managed Keys)

### Решение
**Custodial** — платформа генерирует и хранит приватные ключи. Пользователь не имеет доступа к ключам напрямую.

### Обоснование
| Критерий | Custodial ✅ | Non-custodial |
|----------|-------------|---------------|
| UX для массового пользователя | Простой (PIN вместо seed) | Сложный (seed phrase) |
| Скорость транзакций | Мгновенная (internal ledger) | Зависит от блокчейна |
| Восстановление доступа | Через TG + KYC | Невозможно без seed |
| P2C конвертация | Контролируемая | Сложная |
| Регуляторные требования | Проще для VASP | Серая зона |
| Риск потери ключей пользователем | Нулевой | Высокий |

### Компромисс
- Пользователь доверяет платформе → нужна безопасность ключей на нашей стороне
- В будущем: опциональный self-custody (экспорт ключей) для продвинутых пользователей

---

## 2. Key Storage Architecture

```
┌──────────────────────────────────────────┐
│           HashiCorp Vault                │
│                                          │
│  ┌─────────────────────────────────┐     │
│  │  Transit Secrets Engine         │     │
│  │  (encryption-as-a-service)      │     │
│  │                                 │     │
│  │  master_key (AES-256-GCM)      │     │
│  │  ↓ encrypts                    │     │
│  │  user private keys             │     │
│  └─────────────────────────────────┘     │
│                                          │
│  Auto-unseal: AWS KMS / GCP KMS         │
│  Access: AppRole (API only)              │
│  Audit: Enabled (all operations logged)  │
└──────────────────────────────────────────┘
```

### Поток генерации ключа
```
1. User registers
2. API → Vault: "generate keypair for TRON/TON"
3. Vault generates keypair internally
4. Vault stores encrypted private key
5. Vault returns ONLY public key / address
6. Address saved in PostgreSQL (Wallet table)
7. Private key NEVER leaves Vault
```

### Signing flow (для транзакций)
```
1. PaymentService: "sign TX for user X, amount Y"
2. API → Vault: "sign this TX payload with key of user X"
3. Vault decrypts key, signs, returns signed TX
4. API broadcasts signed TX to blockchain
5. Private key was never exposed to API process
```

### Development Environment
- **Dev/Staging:** Vault dev mode (in-memory, auto-unseal)
- **Production:** Vault HA cluster, auto-unseal via cloud KMS, audit logging

---

## 3. Confirmation Policies

### TRON (USDT TRC-20)
| Параметр | Значение | Обоснование |
|----------|----------|-------------|
| Min confirmations | **19 блоков** (~57 сек) | TRON finality = 19 blocks (SR consensus) |
| Зачисление баланса | После 19 confirmations | Предотвращение double-spend |
| Отображение в UI | "Pending" сразу при обнаружении | UX: пользователь видит что TX замечена |
| Polling interval | **3 сек** | Баланс между скоростью и нагрузкой |
| Max wait time | 10 мин | Если не подтверждено — алерт |

### TON
| Параметр | Значение | Обоснование |
|----------|----------|-------------|
| Min confirmations | **1 блок** (~5 сек) | TON instant finality (BFT consensus) |
| Зачисление баланса | После 1 confirmation | TON не имеет реорганизаций |
| Отображение в UI | "Pending" → "Confirmed" fast | Практически мгновенно |
| Polling interval | **5 сек** | TON блоки ~5 сек |
| Max wait time | 5 мин | Safety net |

### Status Flow
```
TX detected on-chain
  ↓
PENDING (видно пользователю, баланс НЕ зачислен)
  ↓ (достигнуто N confirmations)
CONFIRMED (баланс зачислен в ledger)
  ↓
COMPLETED (финальный статус)
```

### Edge Cases
- **TX dropped/replaced:** Помечаем FAILED после max wait time
- **Duplicate detection:** Идемпотентность по txHash — одна TX = одно зачисление
- **Wrong token sent:** Не зачисляем, алерт в admin panel
- **Amount below minimum:** Зачисляем, но показываем warning (min 10 USDT / 1 TON)

---

## 4. Ledger Model (Double-Entry)

### Принцип
Баланс **НИКОГДА** не хранится как поле. Баланс = SUM(credits) - SUM(debits) из таблицы ledger entries.

### Структура

```
LedgerEntry:
  id          UUID
  userId      UUID
  walletId    UUID
  type        CREDIT | DEBIT
  amount      Decimal(20,8)   — всегда положительное
  reference   String          — "deposit:{txHash}" | "payment:{txId}" | "fee:{txId}"
  txHash      String?         — blockchain tx hash
  balance     Decimal(20,8)   — running balance AFTER this entry
  metadata    JSON
  createdAt   DateTime
  
  @@unique([reference])       — идемпотентность!
  @@index([userId, walletId, createdAt])
```

### Примеры записей

**Депозит 100 USDT:**
```
{ type: CREDIT, amount: 100.0, reference: "deposit:TRX...abc", balance: 100.0 }
```

**Оплата 9.58 USDT (включая комиссию):**
```
{ type: DEBIT, amount: 9.44, reference: "payment:uuid-123", balance: 90.56 }
{ type: DEBIT, amount: 0.14, reference: "fee:uuid-123", balance: 90.42 }
```

### Идемпотентность
- Уникальный `reference` на каждую запись
- Повторная попытка зачисления той же TX → conflict → skip
- Zero possibility of double-credit

### Баланс пользователя
```sql
SELECT 
  SUM(CASE WHEN type = 'CREDIT' THEN amount ELSE 0 END) -
  SUM(CASE WHEN type = 'DEBIT' THEN amount ELSE 0 END) as balance
FROM ledger_entries
WHERE user_id = ? AND wallet_id = ?
```

### Кеширование баланса
- `running_balance` в каждой записи — денормализация для быстрого чтения
- Redis кеш баланса с TTL 10 сек
- При расхождении: пересчёт из ledger (source of truth)

---

## 5. Hot/Cold Wallet Architecture

```
┌─────────────────────────────────┐
│  HOT WALLET (online)            │
│                                 │
│  Balance: ~$10,000 USDT         │
│  Purpose: daily operations      │
│  Auto-replenish from cold       │
│  when balance < $5,000          │
│                                 │
│  Keys: in Vault (auto-sign)     │
└─────────────────────────────────┘
          ↑ replenish
┌─────────────────────────────────┐
│  COLD WALLET (offline)          │
│                                 │
│  Balance: main reserves         │
│  Purpose: storage               │
│  Transfers: manual approval     │
│  (multisig 2-of-3)             │
│                                 │
│  Keys: hardware / air-gapped    │
└─────────────────────────────────┘
```

### Для MVP
- **Только hot wallet** (Vault-managed)
- Cold wallet — после достижения $50K+ в hot wallet
- Лимит на hot wallet: настраиваемый через ENV

---

*Все решения зафиксированы. Переходим к реализации Sprint 2.*
