# RightWallet — Совместный Review (Friday + Valera)

**Дата:** 2025-04-24  
**Скоп:** `payment/`, `transfer/`, `wallet/` + frontend self-custody  

---

## 🔴 Critical — Требуют немедленного фикса

### CR-1: Transfer execute — нет PIN-проверки
**Файл:** `apps/api/src/transfer/transfer.service.ts`  
**Строки:** `execute()` метод  
Перевод P2P выполняется без проверки PIN. Любой, кто получил доступ к сессии, может списать средства. Добавить `await this.pinService.verifyPin(senderId, body.pin)` перед debit.

### CR-2: Transfer — неатомарный debit+credit
**Файл:** `apps/api/src/transfer/transfer.service.ts`  
**Строки:** 77–101  
Debit и credit — отдельные вызовы. Если сервер упадёт между ними, деньги исчезнут (sender списались, recipient не зачислились). Нужно обернуть в единую транзакцию Prisma.

### CR-3: Idempotency fallback — не идемпотентный
**Файл:** `apps/api/src/transfer/transfer.controller.ts`  
**Строка:** 31  
`idempotencyKey || \`${req.user.id}:${Date.now()}\`` — если заголовок отсутствует, fallback меняется каждую миллисекунду. Race condition: два быстрых запроса = двойное списание.

### CR-4: `getAvailableBalance()` возвращает кэшированный баланс, а не available
**Файл:** `apps/api/src/wallet/ledger.service.ts`  
**Строки:** 290–295  
Комментарий говорит "available = current running balance", но это неверно. `getAvailableBalance()` просто вызывает `getBalance()`, который возвращает кэшированный balance. В `hold()` вычисление available делается внутри транзакции, но нет отдельного метода. Любой внешний вызов `getAvailableBalance()` получит неверные данные.

### CR-5: Ledger stress test — race condition в балансе
**Тест:** `npm run ledger:stress`  
**Результат:** `invariant violated: last balance mismatch`  
Конкурентные операции приводят к несовпадению баланса. `pg_advisory_xact_lock` используется, но видимо недостаточно.

---

## 🟠 High — Серьёзные, но не критические

### HI-1: PIN unit test — сломанный мок Redis
**Тест:** `npm run pin:unit`  
Мок не реализует `this.redis.get()`. Тесты падают с `this.redis.get is not a function`.

### HI-2: Webhook smoke test — проверка production env
**Тест:** `npm run webhook:smoke`  
Падает из-за `PAYOUT_PROVIDER=stub forbidden in production`. В dev-режиме NODE_ENV неправильно определяется.

### HI-3: Ledger ordering test — дублирование ID
**Тест:** `npm run ledger:ordering:unit`  
`Unique constraint failed on the fields: (id)` — тест генерирует дублирующиеся UUID.

### HI-4: JWT_SECRET fallback — слабый секрет в dev
**Файл:** `apps/api/src/auth/auth.service.ts`  
**Строка:** 69  
`'dev-secret-change-in-production'` — если забыть выставить env в production, секрет предсказуем.

### HI-5: Mnemonic validation — только word count
**Файл:** `frontend/tg-mini-app/src/stores/selfCustody.ts`  
`validateMnemonic()` проверяет только 24 слова. Нет BIP39 checksum validation. Пользователь может импортировать невалидный seed.

### HI-6: Dev address generation — предсказуемые адреса
**Файл:** `apps/api/src/wallet/wallet.service.ts`  
SHA256 от `userId:network:JWT_SECRET`. Если JWT_SECRET предсказуем в dev, адреса тоже предсказуемы.

### HI-7: `checkVelocity()` — несоответствие сообщения и логики
**Файл:** `apps/api/src/payment/payment.service.ts`  
Сообщение: "Подождите 5 минут", но окно = 10 секунд.

### HI-8: Rate lock TTL < HOLD TTL
Rate lock истекает через 30 секунд, hold — через 60. Если rate истёк, но hold существует, возможна обработка с устаревшим курсом.

### HI-9: Transfer preview — нет PIN проверки
Контроллер preview не требует PIN, но возвращает баланс и данные получателя.

---

## 🟡 Medium

### MD-1: `localStorage` для encrypted seed — не secure storage
**Файл:** `frontend/tg-mini-app/src/stores/selfCustody.ts`  
Browser extensions могут читать localStorage. Рассмотреть `sessionStorage` или WebAuthn.

### MD-2: `tronweb` dynamic import — supply chain риск
**Файл:** `frontend/tg-mini-app/src/lib/crypto.ts`  
Версия не закреплена. CDN compromise = код может быть подменён.

### MD-3: Seed export — нет дополнительной аутентификации
**Файл:** `frontend/tg-mini-app/src/stores/selfCustody.ts`  
`exportMnemonic()` расшифровывает и возвращает seed только по PIN.

### MD-4: No auto-wipe после множества попыток
После lockout злоумышленник может повторять попытки бесконечно. Нет механизма wipe после N lockout-циклов.

### MD-5: `buildUsdtTransfer` — `Math.round(amount * 1e6)` потеря точности
**Файл:** `apps/api/src/blockchain/tron.service.ts`  
Для больших сумм round может терять precision.

### MD-6: `payment.controller.ts` — отсутствие DTO validation
`preview` и `confirm` endpoint'ы не используют class-validator DTO. Прямой доступ к body без валидации.

### MD-7: `rate.service.ts` — empty catch блоки
Все `catch {}` в `fetchRates` глотают ошибки без логирования.

### MD-8: `relaySignedTx` — `IsObject()` не валидирует структуру
DTO `RelayTxDto` принимает `signedTx: any` — нет структурной валидации подписанной транзакции.

---

## 🟢 Low / Info

### LO-1: `TODO: fetch real-time exchange rates` в wallet.service.ts
Хардкод `TRON_USDT: 90.0`, `TON: 400.0`.

### LO-2: `velocity` — `redis.incr` + `expire` неатомарны
Между incr и expire может быть race condition.

### LO-3: Frontend dev server — требует API backend
Без запущенного API фронт показывает "Ошибка подключения" (ожидаемо).

---

## Тестовые результаты

| Тест | Статус | Примечание |
|------|--------|------------|
| tg:smoke | ✅ PASS | — |
| pin:unit | ❌ FAIL | Redis mock broken |
| admin:rbac:unit | ✅ PASS | — |
| webhook:smoke | ❌ FAIL | Env check |
| ledger:ordering:unit | ❌ FAIL | Duplicate ID |
| ledger:stress | ❌ FAIL | Balance mismatch |

**Итого: 2/6 тестов проходят**

---

## Self-Custody: Что работает хорошо ✅

1. Seed **только на клиенте** — никогда не отправляется на сервер
2. **AES-GCM-256** с PBKDF2 (100k итераций), случайный salt + IV
3. **PIN lockout** — 5 попыток, экспоненциальный backoff до 1 часа
4. Приватный ключ **только в памяти** — очищается при lock()
5. **Auto-lock** — по таймауту бездействия
6. Vault-backed key generation в production (private key не покидает Vault)

---

*Составлено Friday + Valera на основе code inspection и test runs.*
