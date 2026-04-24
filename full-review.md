# RightWallet — Полный Code Review (Friday, заменяющий Valera)

**Дата:** 2025-04-24  
**Скоп:** payment/, transfer/, wallet/ — file-by-file, line-by-line  

---

## 📁 apps/api/src/payment/

### payment.controller.ts

**L27-L31** `preview()` — нет DTO валидации. Принимает `{ qrData: string; payNetwork: string }` напрямую из body без class-validator. Можно передать пустую строку или невалидный network.

**L33-L45** `confirm()` — проверяет `Idempotency-Key` заголовок, но тип `string` — нет форматной валидации UUID.

**L47-L57** `getStatus()` — `paymentId` из Param без валидации формата UUID.

**L59-L86** `events()` — SSE endpoint. Потенциальная проблема: `lastStatus` замыкается в Observable, но если клиент переподключается, новый Observable создаётся с пустым `lastStatus`. Это ок, но при быстром reconnect может пропустить изменение между отключением и новым подключением (no replay buffer).

### payment.service.ts

**L11-L20** Константы: `RATE_LOCK_TTL = 30`, `HOLD_TTL = 60`. Rate lock истекает быстрее, чем hold. Если rate lock истёк, но hold существует, confirm выдаст "Курс истёк", хотя деньги уже зарезервированы.

**L37-L40** `createPreview()` — Parse QR. Нет try/catch вокруг `qrParser.parse()`. Если парсер бросает exception (маловероятно, но возможно при крайне длинном input), вылетит 500.

**L49-L52** Проверка balance: вызывает `this.ledger.getAvailableBalance()`. ⚠️ Этот метод (см. ledger.service.ts) возвращает кэшированный balance, а не actual available. **BUG.**

**L79-L88** Lock rate в Redis: `JSON.stringify({...lockedAt: Date.now()...})`. `lockedAt` не используется при проверке в confirm — проверяется только существование ключа. Можно было бы проверять timestamp для grace period.

**L104** `confirmPayment()` — idempotency: `await this.redis.setnx(idemKey, paymentId, HOLD_TTL + 30)`. Если Redis перезапустится между preview и confirm, ключ пропадает.

**L108-L111** User lock: `redis.setnx` для "один платёж за раз". Нет обработки случая, когда предыдущий платёж застрял (клиент ушёл после preview) — lock повиснет на USER_LOCK_TTL секунд.

**L116** `checkVelocity()` — velocity check. См. ниже.

**L120-L123** Rate lock check: `const rateLockStr = await this.redis.get(...)`. Если Redis недоступен — 500 вместо graceful degradation.

**L125-L136** PIN verification: правильно обёрнуто в try/catch с логированием. ✅

**L150-L155** HOLD creation: вызывает `this.ledger.hold()`. Это атомарно (см. ledger). ✅

**L157-L161** Duplicate hold: возвращает статус 'DEBIT_RESERVED' без дополнительной проверки. Если hold был создан, но settlement ещё не прошёл — это корректно.

**L168-L180** Settlement enqueue: Redis `set` + `lpush`. Неатомарно: если `set` прошёл, а `lpush` нет — settlement job не увидит платёж.

**L203-L213** `checkVelocity()`:
- `const count = await this.redis.incr(key);` + `if (count === 1) await this.redis.expire(key, VELOCITY_WINDOW);` — **неатомарно**. Race condition: два параллельных запроса, оба видят count=1, оба пытаются expire. В Redis это не критично (idempotent), но window может быть неправильным.
- Сообщение ошибки: "Подождите 5 минут", но `VELOCITY_WINDOW = 10` секунд. **Несоответствие.**

**L215-L219** `updatePaymentStatus()` — простой update. ✅

### rate.service.ts

**L24-L25** `getLockedRate()`:
- `const pair = network.toUpperCase() === 'TON' ? 'TON_RUB' : 'USDT_RUB'` — TON проверяется, но в остальном коде везде USDT_RUB. Если передать 'TRON_USDT', получим 'USDT_RUB'. ✅

**L27-L31** Cache check: `const cached = await this.redis.get(cacheKey)`. Если cached !== null, парсит JSON. Нет обработки invalid JSON.

**L34-L46** Fallback: если `sources.length === 0`, возвращает hardcoded fallback. В production это может привести к неправильным курсам.

**L48-L57** Median calculation: корректно. ✅

**L59-L64** Circuit breaker: `if (interExchangeSpread > 3)` — проверяет > 3%, но не логирует какие именно биржи дали расхождение. При отказе бросает generic Error.

**L68-L78** Cache: `await this.redis.set(cacheKey, JSON.stringify(result), RATE_CACHE_TTL)` — кэширует на 5 секунд. ✅

**L86-L121** `fetchRates()`:
- Все 3 catch-блока пустые `{}`. **Нет логирования ошибок.** Если все биржи недоступны — никакого audit trail.
- Binance: `symbol = \`${base}\${quote}\`` — для USDT_RUB получается 'USDTRUB', но правильный символ на Binance 'USDTRUB'. Вроде ок.
- OKX: `instId = \`${base}-${quote}\`` — 'USDT-RUB'. OKX поддерживает.
- Bybit: `symbol = \`${base}\${quote}\`` — 'USDTRUB'. Bybit использует другой формат обычно.

### limit.service.ts

**L8-L13** `LIMITS` — хардкод. Нет способа динамически менять без деплоя.

**L18-L19** `POOL_LOW_THRESHOLD = 0.1`, `POOL_LOW_MAX_TX = 10_000`. Если пул ниже 10% — запрещает платежи > 10k. Но нет уведомления админам о низком пуле.

**L30-L35** `preCheck()`:
- Проверяет `user.isBlocked`. ✅
- KYC level mapping корректен. ✅

**L51-L56** New account check: `accountAge < NEW_ACCOUNT_HOURS * 60 * 60 * 1000`. Проверяет только по `user.createdAt`. Если пользователь зарегистрировался, но не использовал кошелёк 23 часа — всё равно считается "новым".

**L78-L87** `check()`:
- Вызывает `preCheck()`, затем обновляет Redis counters. **Нет транзакции** между preCheck и incrbyfloat. Race condition: два параллельных confirm пройдут preCheck, оба инкрементируют counters, оба могут превысить limit.

**L94-L96** `release()`:
- `await this.redis.incrbyfloat(..., -fiatAmount)` — уменьшает счётчик. Но не проверяет, что не ушёл в отрицательное. Если release вызвать дважды — счётчик станет отрицательным.

**L113-L120** `checkDailyCount()`:
- `const count = val ? parseInt(val) : 0`. Redis counter инкрементируется в `check()`, но preCheck тоже вызывается в preview. Если preview вызывается, но confirm не происходит — счётчик всё равно инкрементируется? Нет, `check()` вызывается только в confirm. ✅

**L129-L130** `todayKey()` / `monthKey()`: `new Date().toISOString().slice(0, 10)` — использует UTC. Для пользователей в Москве это может быть неправильным днём в 00:00-03:00.

### qr-parser.service.ts

**L18-L39** `parse()`:
- СБП QR: `qrData.includes('qr.nspk.ru')` — простая string check. Можно обмануть, передав 'qr.nspk.ru' где угодно в строке.
- EMV QR: `qrData.startsWith('000')` — любая строка, начинающаяся с '000', будет интерпретирована как EMV. Ложные срабатывания.
- Простой формат: `qrData.includes(':')` — очень широкое совпадение.

**L42-L58** `parseSbpQr()`:
- `new URL(url)` — может бросить при invalid URL. Обёрнуто в try/catch. ✅
- `params.get('sum') ? Number(params.get('sum')) / 100 : undefined` — если 'sum' не число, получим NaN. Не проверяется.

**L60-L83** `parseEmvQr()`:
- `parseInt(data.substring(pos + 2, pos + 4))` — если len = '0a' (hex?), parseInt даст 0, и цикл сломается. EMV TLV не поддерживает hex, но input может быть чем угодно.
- `while (pos < data.length - 4)` — если data.length = 5, условие `5 - 4 = 1`, pos=0 < 1 — true. Но `pos + 4 = 4`, `pos + 4 + len` может выйти за bounds при len > 1. Вроде защищено условием.

---

## 📁 apps/api/src/transfer/

### transfer.controller.ts

**L12-L16** `@ApiTags('Transfer')` — swagger tag. ✅

**L18-L23** `preview()`:
- Принимает `TransferPreviewDto`. Нет PIN проверки. Любой аутентифицированный пользователь может узнать баланс и имя получателя по username. **Информационная утечка?** Можно перебирать usernames и узнавать, кто использует сервис.

**L25-L35** `execute()`:
- ⚠️ **КРИТИЧЕСКО**: Нет PIN проверки! Любой, кто получил access token, может переводить средства.
- `idempotencyKey || \`${req.user.id}:${Date.now()}\`` — если заголовок отсутствует, fallback использует Date.now(). **Не идемпотентный.** Два быстрых запроса = двойное списание.

### transfer.service.ts

**L1-L7** Импорты: использует `WalletService` и `PrismaService`. Нет импорта `PinService` — поэтому нет PIN проверки.

**L15-L48** `preview()`:
- Проверяет recipient по username. ✅
- Проверяет, что sender != recipient. ✅
- Проверяет balance. ✅
- Возвращает recipientId — sensitive data? Если username скрыт, но recipientId — internal UUID, это может быть использовано для enumeration.

**L50-L80** `execute()`:
- ⚠️ **КРИТИЧЕСКО**: Нет PIN проверки. Повторяю.
- `const { senderId, recipientId, amount, network, idempotencyKey } = dto;` — принимает `recipientId` из DTO. Но `preview()` возвращал `recipientId` — можно передать другой ID? Нет, DTO `TransferExecuteDto` — проверим.

**L52-L55** Поиск sender wallet. ✅

**L57-L62** Поиск recipient wallet. Если не найден — 400. ✅

**L64-L68** Idempotency check: `await this.prisma.transaction.findFirst({ where: { idempotencyKey } })`. **Проблема**: idempotencyKey может быть пустым (если не передан). Тогда `findFirst` найдёт любую транзакцию с пустым idempotencyKey — первую в БД. Это ложное срабатывание.

**L77-L101** Debit + Credit:
- `await this.ledger.debit(...)` — списывает у sender.
- `await this.ledger.credit(...)` — зачисляет recipient.
- **Между ними нет транзакции.** Если сервер упадёт после debit, но до credit — деньги исчезают (sender списались, recipient не получил).
- Нет rollback механизма.

**L90-L101** Credit: если credit падает (например, recipient wallet заблокирован), sender уже потерял деньги. Нет компенсации.

**L103-L116** Transaction record: создаёт запись в `prisma.transaction`. Но если debit прошёл, а credit нет — запись создаётся со статусом COMPLETED. **Некорректный статус.**

**L118-L127** `getTransferStatus()`:
- Ищет по `idempotencyKey`. Если idempotencyKey не уникален (пустой или дубль) — может вернуть не ту транзакцию.

### transfer.dto.ts

**L1-L11** `TransferPreviewDto`:
- `recipientUsername` — `@IsString()`, `@IsNotEmpty()`. Нет `@Length()` или `@Matches()` для username format.
- `amount` — `@IsNumber()`, `@Min(0.01)`. ✅
- `network` — `@IsString()`, `@IsIn(['TRON_USDT'])`. ✅

**L13-L26** `TransferExecuteDto`:
- `recipientId` — `@IsUUID()`. ✅
- `amount` — `@IsNumber()`, `@Min(0.01)`. ✅
- `network` — `@IsIn(['TRON_USDT'])`. ✅
- `idempotencyKey` — `@IsString()`, `@IsOptional()`. ⚠️ Нет `@IsUUID()` — может быть любая строка.

---

## 📁 apps/api/src/wallet/

### wallet.controller.ts

**L15-L25** `@Get('balance')` — возвращает все балансы пользователя. ✅

**L27-L32** `@Get('deposit/:network')` — `network` Param без валидации. Можно передать любую строку.

**L34-L44** `@Get('transactions')` — `limit` и `offset` Query без `@ParseIntPipe()`. `limit || 20` — если передать `limit=999999`, вернёт огромный result set. **DoS вектор.**

**L46-L49** `@Get('transactions/:id')` — `id` Param без UUID валидации.

**L51-L56** `@Post('register-address')` — принимает `RegisterAddressDto`. ✅

**L58-L62** `@Post('notify-tx')` — "UX hint, not trusted". ✅

**L64-L68** `@Post('build-tx')` — возвращает unsigned tx. Нет дополнительной авторизации (только JWT). Любой аутентифицированный пользователь может строить tx от имени своего wallet.

**L70-L74** `@Post('relay')` — принимает `signedTx: any`. См. `RelayTxDto`.

### wallet.service.ts

**L19-L22** `getBalance()`:
- TODO на L23: hardcoded exchange rates `{ TRON_USDT: 90.0, TON: 400.0 }`. **Не реализовано.**

**L38-L42** `getDepositAddress()` — "fast path":
- `await this.prisma.wallet.findUnique({ where: { userId_network: { userId, network: networkEnum } } })` — ищет wallet. ✅

**L47-L71** Address generation:
- Production: `this.vault.generateKey()`. ✅
- Dev fallback (L55-L70): `require('crypto')` в runtime. `SHA256(userId:network:JWT_SECRET)`. Если `JWT_SECRET` предсказуем — адреса предсказуемы. ⚠️
- TRON адрес: `'T' + seed.slice(0, 33)` — может создать невалидный TRON адрес (не base58 check). В dev-only, но всё равно.

**L73-L85** Upsert:
- `prisma.wallet.upsert()` — атомарно по unique constraint. ✅
- Catch на L80-L85: "concurrent creation: re-read". Если upsert падает с unique constraint, повторно читает. Но если ошибка была другая — re-throw. ✅

**L87-L98** DepositWatch upsert:
- `prisma.depositWatch.upsert()` с catch, который логирует warn. Если depositWatch создать не удалось — wallet создан, но мониторинга нет. **Silent failure.**

**L116-L124** `initializeWallets()`:
- Создаёт оба wallet. Если один падает — второй не создаётся? Нет, `for...of` с await — последовательно. Если первый падает, второй не вызовется. Но обычно оба должны работать.

**L150-L161** `registerSelfCustodyAddress()`:
- Проверяет existing wallet. ✅
- Создаёт wallet с `custody: 'SELF_CUSTODY'`. ✅
- Нет проверки, что адрес действительно принадлежит пользователю (например, через подпись).

**L163-L177** `notifySelfCustodyTx()`:
- "UX hint, not trusted" — комментарий говорит, что не trusted. Но всё равно создаёт `transaction` запись со статусом PENDING. Если злоумышленник знает txHash чужой транзакции, может создать дубль? `findUnique({ where: { txHash } })` — проверяет уникальность. ✅

**L179-L190** `buildUnsignedTx()`:
- Проверяет custody === 'SELF_CUSTODY'. ✅
- Нет rate limit — можно спамить build-tx запросы.

**L192-L211** `relaySignedTx()`:
- Проверяет `rawData.contract?.[0]?.parameter?.value?.owner_address` — очень специфично для TRON. Если формат tx другой — упадёт.
- `senderBase58 = this.tron.hexToBase58(ownerAddress)` — если ownerAddress уже base58, hexToBase58 даст мусор.
- Сравнение `senderBase58 !== wallet.address` — чувствительно к case? TRON адреса base58case-sensitive.

### ledger.service.ts

**L11-L12** `BALANCE_CACHE_TTL = 10` — кэш баланса на 10 секунд. Высокая нагрузка = stale data.

**L18-L36** `withWalletTx()`:
- `pg_advisory_xact_lock(hashtext(${lockKey}))` — использует хэш строки как lock ID. Возможна коллизия хэша (редко, но возможно). Нет `pg_advisory_lock` (non-transactional) — lock освобождается при commit/rollback. ✅
- Retry loop на `P2034` (serialization failure). 5 попыток. ✅

**L48-L76** `credit()`:
- Проверяет `amount <= 0`. ✅
- Создаёт `ledgerEntry` с `type: 'CREDIT'`. ✅
- Catch `P2002` (unique constraint) — возвращает текущий balance. ✅

**L78-L115** `debit()`:
- Проверяет `currentBalance < amount`. ✅
- Проверяет `currentBalance - amount < 0` — избыточно, т.к. предыдущая проверка уже это делает.
- Нет проверки "available balance minus holds" — просто проверяет текущий running balance. Если есть active holds, debit может списать деньги, которые уже зарезервированы. **Возможна over-debit.**

**L117-L172** `hold()`:
- Вычисляет `activeHolds` через `aggregate({ _sum: { amount: true } })`. Но `RELEASE` — это CREDIT, который восстанавливает balance. Почему `activeReleases` вычитаются из `activeHolds`? Потому что hold = DEBIT (уменьшает balance), release = CREDIT (увеличивает balance). Но тогда available = currentBalance - holdTotal. Это неправильно: если hold уже уменьшил balance, то `currentBalance` уже меньше. Вычитание holdTotal ещё раз даст `available = balance - holds`, что равно `balance - holds`, но balance уже включает holds... Это запутанная логика.

**L168-L171** `getAvailableBalance()`:
- `const balance = await this.getBalance(userId, walletId); return balance;` — **просто возвращает balance.** Не вычисляет available. Комментарий говорит "active holds already deducted", но это зависит от того, как считать. Если balance = running balance после всех операций, то holds (DEBIT) уже уменьшили его. Но release (CREDIT) увеличил. Так что available = balance. **Возможно корректно для running balance model.**

**L173-L194** `getVerifiedBalance()`:
- Вычисляет через aggregate credits - debits. Это source of truth. ✅
- Но не используется нигде в production flow.

**L196-L224** `release()`:
- Создаёт CREDIT entry. Увеличивает balance. ✅
- Нет проверки, что release соответствует существующему hold (можно release произвольную сумму).

**L226-L261** `settle()`:
- Создаёт SETTLE entry с `amount: 0`. Audit trail. ✅
- Создаёт FEE entry с `amount: 0`. Audit trail. ✅
- Не проверяет, что hold существует и сумма соответствует.

---

## 🧪 Тестовые результаты (итог)

| Тест | Статус | Примечание |
|------|--------|------------|
| tg:smoke | ✅ PASS | |
| pin:unit | ❌ FAIL | Redis mock: `this.redis.get is not a function` |
| admin:rbac:unit | ✅ PASS | |
| webhook:smoke | ❌ FAIL | `PAYOUT_PROVIDER=stub forbidden in production` |
| ledger:ordering:unit | ❌ FAIL | `Unique constraint failed on the fields: (id)` |
| ledger:stress | ❌ FAIL | `invariant violated: last balance mismatch` |
| e2e:final | ✅ PASS | 10/10 passed |

**Итого: 3/7 проходят**

---

## 🔐 Self-Custody (frontend)

### ✅ Что работает:
1. Seed только на клиенте — никогда не уходит на сервер.
2. AES-GCM-256 + PBKDF2 (100k итераций), случайный salt + IV каждый раз.
3. PIN lockout — 5 попыток, экспоненциальный backoff (1→2→4→8→...→60 мин).
4. Auto-lock через 30 секунд при background.
5. Private key только в памяти — очищается при lock().

### ⚠️ Проблемы:
1. **Mnemonic validation только word count** — нет BIP39 checksum. Пользователь может импортировать невалидный seed.
2. **Seed в localStorage** — browser extensions могут читать. `sessionStorage` или WebAuthn лучше.
3. **PIN hash в localStorage** — `PinPad.tsx` хранит `rw_pin_hash` в localStorage. Если злоумышленник получит доступ к localStorage, может проверять PIN offline (brute-force, хотя SHA-256 замедляет).
4. **TronWeb dynamic import** — supply chain риск.
5. **Shasta testnet fallback** — `crypto.ts` падает на Shasta если MAINNET_RPC не задан. Пользователь может не заметить.
6. **No auto-wipe** — после lockout можно повторять бесконечно.

---

## 🔴 Critical Bugs (требуют фикса)

1. **transfer.execute() без PIN** — любой с токеном переводит деньги.
2. **transfer debit+credit неатомарны** — потеря средств при падении сервера.
3. **transfer idempotency fallback не идемпотентный** — Date.now() меняется каждую мс.
4. **ledger.getAvailableBalance() возвращает кэш** — может быть stale.
5. **limit.check() race condition** — два parallel confirm превысят limit.
6. **ledger.debit() не проверяет holds** — можно списать уже зарезервированные средства.
7. **PinPad хранит PIN hash в localStorage** — offline brute-force возможен.

---

*Составлено Friday. Valera timed out, review взял на себя.*
