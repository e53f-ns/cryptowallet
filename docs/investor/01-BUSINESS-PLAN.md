# CryptoWallet — Business Plan (Draft)

## 1) Vision / Problem / Solution

### Problem
Малые и средние продавцы, которые принимают криптоплатежи, сталкиваются с тремя барьерами:
- сложный UX и низкое доверие у end-user,
- операционные риски settlement (дубли, ошибки статусов, ручные разборы),
- compliance и audit-требования, которые тяжело закрыть быстро.

### Solution
CryptoWallet делает Telegram-first платежный поток:
- покупатель платит в crypto,
- платформа удерживает/проверяет транзакцию,
- продавец получает fiat settlement в предсказуемом SLA,
- все ключевые события логируются с trace/audit.

### Why now
- Telegram Mini App как канал дистрибуции с низким friction.
- Растущий запрос на bridge между криптоплатежами и фиатным контуром для SMB.
- Ужесточение требований к прозрачности операций → спрос на контролируемую инфраструктуру.

---

## 2) Product

### Core модули
- Auth (Telegram initData + JWT + PIN)
- Wallet/Ledger (баланс, hold/debit/credit)
- Payment (preview/confirm/status)
- Withdrawal
- Settlement (webhook/adapter/reconciliation)
- Admin (manual review, аудит, отчётность)

### MVP scope (на ближайший релиз)
- Telegram onboarding
- Депозит адреса
- Fiat payout базовый поток
- Admin monitoring + ручной контроль аномалий

### KPI продукта
- Payment success rate
- Settlement TAT (time-to-settle)
- Доля manual review
- Fraud/chargeback-like incidents
- Retention мерчантов (M1/M3)

---

## 3) Market

### ICP (Ideal Customer Profile)
1. Telegram-native merchants и сервисы
2. P2C обменные/платежные сценарии с высоким volume мелких транзакций
3. SMB, которым критичны скорость интеграции и прозрачный audit trail

### TAM/SAM/SOM (подход)
- TAM: глобальный рынок crypto payment infrastructure
- SAM: Telegram + выбранные юрисдикции + supported corridors
- SOM (24 мес): ниша ранних Telegram-first мерчантов и партнёров

> Для инвесторской версии вставить цифры по целевым гео и вертикалям (отдельной таблицей).

---

## 4) Business model

### Источники выручки
- Take-rate с каждой транзакции (основной)
- FX/settlement spread (где разрешено)
- SaaS fee для premium merchants (аналитика/лимиты/API SLA)
- Enterprise onboarding / custom integrations

### Unit economics (каркас)
- Revenue per tx = GMV * take-rate
- Variable cost per tx = bank rails + infra + risk ops
- Contribution margin = Revenue - Variable cost

Цель: выйти на contribution-positive до конца года 1 в core сегменте.

---

## 5) Go-To-Market

### Каналы
- Партнёрства с Telegram ecosystems
- Комьюнити и реферальные механики
- Прямые пилоты с мерчантами
- Контент/кейсы по снижению settlement friction

### План 0–12 месяцев
- Q1: 3–5 design partners, пилоты, доведение core reliability
- Q2: beta cohort, стабилизация SLA и антифрод-процедур
- Q3: масштабирование acquisition + self-serve onboarding
- Q4: выход в следующую страну/коридор

---

## 6) Operations & Risk

### Критичные риски
- Security/authorization gaps
- Settlement integrity при replay/out-of-order событиях
- Зависимость от внешних провайдеров (банк, KYC, rate sources)
- Compliance drift при масштабировании

### Mitigation
- Формальная state machine платежей
- Строгий webhook verification + idempotency model
- Dual-control в manual review
- Runbooks + chaos testing + DR drills

---

## 7) Team & Hiring Plan

Текущая команда (ядро): Product + Backend + QA + DevOps + Compliance.

План найма на 12 мес:
- Senior backend (payments/ledger)
- Security engineer
- Ops/risk analyst
- Partner success manager

---

## 8) Funding ask

### Раунд
Pre-seed / Seed (под финальные цифры).

### Use of funds (примерная структура)
- 40% — Product & Engineering
- 20% — Security / Compliance / Legal
- 25% — GTM & partnerships
- 15% — Ops runway

### Milestones до следующего раунда
1. Закрыть P0 security/settlement блокеры
2. Достичь целевого GMV и transaction success
3. Подтвердить повторяемый acquisition channel
4. Подготовить compliance-ready data room
