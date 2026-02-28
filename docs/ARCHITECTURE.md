# Архитектура бэкенда — CryptoWallet
**Автор:** Max (Senior Dev) | **Дата:** 2026-02-28 | **Версия:** 1.0

---

## 1. Обзор архитектуры

```
┌─────────────────────────────────────────────────────┐
│                    КЛИЕНТЫ                          │
│  ┌──────────────┐  ┌──────────┐  ┌──────────────┐  │
│  │ TG Mini App  │  │   PWA    │  │  TG Bot API  │  │
│  └──────┬───────┘  └────┬─────┘  └──────┬───────┘  │
└─────────┼───────────────┼───────────────┼───────────┘
          │               │               │
          ▼               ▼               ▼
┌─────────────────────────────────────────────────────┐
│                 API GATEWAY (Nginx)                  │
│            SSL · Rate Limit · CORS                   │
└──────────────────────┬──────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────┐
│                 BACKEND (NestJS)                     │
│                                                      │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐            │
│  │   Auth   │ │  Wallet  │ │  Payment  │            │
│  │ Service  │ │ Service  │ │  Service  │            │
│  └────┬─────┘ └────┬─────┘ └─────┬─────┘            │
│       │            │             │                   │
│  ┌────┴─────┐ ┌────┴─────┐ ┌────┴──────┐            │
│  │   KYC    │ │ Blockchain│ │  Exchange │            │
│  │ Service  │ │  Service  │ │  Service  │            │
│  └──────────┘ └──────────┘ └───────────┘            │
│                                                      │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐            │
│  │ Referral │ │  Limit   │ │   AML     │            │
│  │ Service  │ │ Service  │ │  Service  │            │
│  └──────────┘ └──────────┘ └───────────┘            │
│                                                      │
│  ┌──────────────────────────────────────┐            │
│  │         Event Bus (BullMQ/Redis)     │            │
│  └──────────────────────────────────────┘            │
└─────────────────────────────────────────────────────┘
          │               │               │
          ▼               ▼               ▼
┌────────────┐  ┌──────────────┐  ┌───────────────┐
│ PostgreSQL │  │    Redis     │  │  Vault/HSM    │
│  (данные)  │  │ (кеш/сессии) │  │ (ключи)       │
└────────────┘  └──────────────┘  └───────────────┘
          │               │
          ▼               ▼
┌────────────────┐  ┌──────────────────┐
│  TRON Node /   │  │  TON Lite Server  │
│  TronGrid API  │  │  / TON Center     │
└────────────────┘  └──────────────────┘
```

---

## 2. Стек технологий

| Слой | Технология | Почему |
|------|-----------|--------|
| Runtime | Node.js 20 LTS | Экосистема, скорость, async I/O |
| Framework | NestJS | Модульность, DI, TypeScript first |
| ORM | Prisma | Type-safe, миграции, отличный DX |
| БД | PostgreSQL 16 | Надёжность, JSON, транзакции |
| Кеш/Очереди | Redis 7 + BullMQ | Сессии, курсы, job queue |
| Auth | Passport.js + JWT | Telegram OAuth, session management |
| Blockchain TRON | TronWeb SDK | Официальный SDK |
| Blockchain TON | @ton/ton + @ton/crypto | Официальный SDK |
| KYC | Sumsub Web SDK | Лидер рынка, хороший API |
| Key Storage | HashiCorp Vault | Приватные ключи, секреты |
| Контейнеры | Docker + Compose | Изоляция, воспроизводимость |
| CI/CD | GitHub Actions | Автотесты, деплой |
| Мониторинг | Prometheus + Grafana | Метрики, алерты |
| Логирование | Pino + Loki | Структурированные логи |

---

## 3. Структура проекта

```
cryptowallet/
├── apps/
│   ├── api/                    # Основной API сервер
│   │   ├── src/
│   │   │   ├── auth/           # Модуль авторизации
│   │   │   │   ├── auth.controller.ts
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── telegram.strategy.ts
│   │   │   │   ├── jwt.strategy.ts
│   │   │   │   └── pin.service.ts
│   │   │   ├── wallet/         # Модуль кошелька
│   │   │   │   ├── wallet.controller.ts
│   │   │   │   ├── wallet.service.ts
│   │   │   │   ├── balance.service.ts
│   │   │   │   └── transaction.service.ts
│   │   │   ├── payment/        # Модуль платежей
│   │   │   │   ├── payment.controller.ts
│   │   │   │   ├── payment.service.ts
│   │   │   │   ├── qr-parser.service.ts
│   │   │   │   └── p2c-converter.service.ts
│   │   │   ├── blockchain/     # Блокчейн интеграция
│   │   │   │   ├── tron.service.ts
│   │   │   │   ├── ton.service.ts
│   │   │   │   ├── deposit-monitor.service.ts
│   │   │   │   └── address-generator.service.ts
│   │   │   ├── exchange/       # Курсы и конвертация
│   │   │   │   ├── exchange.service.ts
│   │   │   │   ├── price-aggregator.ts
│   │   │   │   └── rate-lock.service.ts
│   │   │   ├── kyc/            # KYC/AML
│   │   │   │   ├── kyc.controller.ts
│   │   │   │   ├── sumsub.service.ts
│   │   │   │   └── aml.service.ts
│   │   │   ├── referral/       # Реферальная система
│   │   │   │   ├── referral.controller.ts
│   │   │   │   └── referral.service.ts
│   │   │   ├── limits/         # Лимиты и риск-менеджмент
│   │   │   │   ├── limits.service.ts
│   │   │   │   └── risk.service.ts
│   │   │   ├── common/         # Общие утилиты
│   │   │   │   ├── guards/
│   │   │   │   ├── interceptors/
│   │   │   │   ├── filters/
│   │   │   │   └── decorators/
│   │   │   └── app.module.ts
│   │   └── test/
│   │
│   ├── bot/                    # Telegram Bot
│   │   ├── src/
│   │   │   ├── bot.service.ts
│   │   │   ├── commands/
│   │   │   └── keyboards/
│   │   └── test/
│   │
│   └── worker/                 # Background workers
│       ├── src/
│       │   ├── deposit-checker.worker.ts
│       │   ├── rate-updater.worker.ts
│       │   ├── aml-checker.worker.ts
│       │   └── notification.worker.ts
│       └── test/
│
├── libs/
│   ├── prisma/                 # DB schema + migrations
│   │   ├── schema.prisma
│   │   └── migrations/
│   ├── common/                 # Shared DTOs, interfaces
│   └── crypto/                 # Crypto utilities
│
├── frontend/
│   ├── tg-mini-app/            # Telegram Mini App (React)
│   │   ├── src/
│   │   │   ├── pages/
│   │   │   ├── components/
│   │   │   ├── hooks/
│   │   │   ├── stores/
│   │   │   └── api/
│   │   └── vite.config.ts
│   └── pwa/                    # PWA (будущее)
│
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env.example
├── package.json
└── turbo.json                  # Turborepo monorepo
```

---

## 4. Схема БД (Prisma)

```prisma
// Пользователь
model User {
  id            String    @id @default(uuid())
  telegramId    String?   @unique
  email         String?   @unique
  pinHash       String
  kycStatus     KycStatus @default(NONE)
  kycLevel      Int       @default(0)
  referralCode  String    @unique @default(cuid())
  referredBy    String?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  wallets       Wallet[]
  transactions  Transaction[]
  sessions      Session[]
  referrals     Referral[]
}

enum KycStatus {
  NONE
  PENDING
  BASIC
  FULL
  REJECTED
}

// Кошелёк (один на каждую сеть)
model Wallet {
  id            String    @id @default(uuid())
  userId        String
  user          User      @relation(fields: [userId], references: [id])
  network       Network
  address       String    @unique
  balance       Decimal   @default(0) @db.Decimal(20, 8)
  createdAt     DateTime  @default(now())

  @@unique([userId, network])
}

enum Network {
  TRON_USDT
  TON
}

// Транзакция
model Transaction {
  id            String          @id @default(uuid())
  userId        String
  user          User            @relation(fields: [userId], references: [id])
  type          TxType
  status        TxStatus        @default(PENDING)
  network       Network
  amount        Decimal         @db.Decimal(20, 8)    // крипто
  fiatAmount    Decimal?        @db.Decimal(20, 2)    // фиат
  fiatCurrency  String?         @default("RUB")
  exchangeRate  Decimal?        @db.Decimal(20, 4)
  fee           Decimal?        @db.Decimal(20, 8)
  txHash        String?
  recipient     String?         // получатель (для QR-оплат)
  qrData        Json?           // сырые данные QR
  metadata      Json?
  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt

  @@index([userId, createdAt(sort: Desc)])
  @@index([status])
}

enum TxType {
  DEPOSIT
  PAYMENT_QR
  WITHDRAWAL_CARD
  WITHDRAWAL_SBP
  REFERRAL_BONUS
}

enum TxStatus {
  PENDING
  PROCESSING
  RATE_LOCKED
  CONFIRMED
  COMPLETED
  FAILED
  CANCELLED
}

// Лимиты
model UserLimit {
  id            String    @id @default(uuid())
  userId        String    @unique
  dailyUsed     Decimal   @default(0) @db.Decimal(20, 2)
  monthlyUsed   Decimal   @default(0) @db.Decimal(20, 2)
  dailyReset    DateTime
  monthlyReset  DateTime
}

// Сессии
model Session {
  id            String    @id @default(uuid())
  userId        String
  user          User      @relation(fields: [userId], references: [id])
  token         String    @unique
  deviceInfo    Json?
  ip            String?
  expiresAt     DateTime
  createdAt     DateTime  @default(now())
}

// Реферальная система
model Referral {
  id            String    @id @default(uuid())
  referrerId    String
  referrer      User      @relation(fields: [referrerId], references: [id])
  refereeId     String    @unique
  status        ReferralStatus @default(PENDING)
  bonusPaid     Decimal   @default(0) @db.Decimal(20, 8)
  createdAt     DateTime  @default(now())

  @@index([referrerId])
}

enum ReferralStatus {
  PENDING
  ACTIVE
  EXPIRED
}

// Курсы (кеш)
model ExchangeRate {
  id        String   @id @default(uuid())
  pair      String   // USDT_RUB, TON_RUB
  rate      Decimal  @db.Decimal(20, 4)
  source    String   // binance, okx, aggregated
  updatedAt DateTime @default(now())

  @@unique([pair, source])
}
```

---

## 5. API Контракты (основные)

### Auth
```
POST /api/auth/telegram          # Telegram OAuth login
  Body: { initData: string }
  Response: { token, user, isNew }

POST /api/auth/pin/setup         # Установка PIN
  Body: { pin: string }
  Headers: Authorization: Bearer <token>

POST /api/auth/pin/verify        # Проверка PIN
  Body: { pin: string }
  Response: { valid: boolean, attemptsLeft: number }
```

### Wallet
```
GET  /api/wallet/balance          # Баланс всех кошельков
  Response: { wallets: [{ network, balance, fiatEquivalent }] }

GET  /api/wallet/deposit/:network # Адрес для пополнения
  Response: { address, qrCode, network, minAmount }

GET  /api/wallet/transactions     # История
  Query: ?type=&limit=&offset=&from=&to=
  Response: { transactions: [...], total, hasMore }

GET  /api/wallet/transactions/:id # Детали транзакции
  Response: { transaction }
```

### Payment
```
POST /api/payment/parse-qr       # Парсинг QR-кода
  Body: { qrData: string }
  Response: { recipient, amount, currency, isValid }

POST /api/payment/preview        # Превью платежа
  Body: { qrData, payNetwork }
  Response: { fiatAmount, cryptoAmount, rate, fee, total, expiresAt }

POST /api/payment/confirm        # Подтверждение оплаты
  Body: { previewId, pin }
  Response: { transactionId, status }

GET  /api/payment/status/:id     # Статус платежа (polling/SSE)
  Response: { status, txHash, completedAt }
```

### Exchange
```
GET  /api/exchange/rates          # Текущие курсы
  Response: { USDT_RUB, TON_RUB, updatedAt }
```

### KYC
```
POST /api/kyc/init               # Инициализация KYC
  Response: { sumsubToken, flowUrl }

POST /api/kyc/webhook             # Sumsub webhook
GET  /api/kyc/status              # Статус верификации
```

---

## 6. Ключевые решения

### Хранение приватных ключей
- **Production:** HashiCorp Vault с auto-unseal
- **Ключи никогда не покидают Vault** — signing происходит внутри
- Hot wallet: минимальный баланс для операций дня
- Cold wallet: основной резерв (мультисиг)

### P2C конвертация (поток)
```
1. Пользователь сканирует QR → парсим сумму в RUB
2. Агрегируем курс USDT/RUB с 3 бирж → берём медиану
3. Фиксируем курс на 30 сек (rate lock в Redis, TTL=30s)
4. Пользователь подтверждает → проверяем лимиты → проверяем баланс
5. Списание крипты с hot wallet
6. Отправка фиата получателю через банк-партнёра
7. Статус: COMPLETED / FAILED
```

### Мониторинг депозитов
```
Worker каждые 3 сек:
1. Проверяет новые транзакции на TRON/TON адресах
2. Подтверждённые (N confirmations) → начисление баланса
3. Event → уведомление пользователю (TG Bot)
```

---

## 7. Безопасность

| Мера | Реализация |
|------|-----------|
| HTTPS only | Nginx + Let's Encrypt |
| Rate limiting | Redis-based, per-user + per-IP |
| PIN brute-force | 5 попыток → блок 5 мин → блок 1 час |
| JWT | RS256, 15 мин access + 7 дней refresh |
| Input validation | class-validator + Zod на фронте |
| SQL injection | Prisma (параметризованные запросы) |
| Key storage | Vault, ключи не в БД/переменных |
| Logging | Без PII/ключей, structured Pino |
| AML | Chainanalysis API для входящих tx |
| Мониторинг | Prometheus алерты на аномалии |

---

*Документ обновляется по мере разработки. Ревью на каждом спринте.*
