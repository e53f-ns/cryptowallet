# Бесплатный деплой RightWallet (ngrok + Cloudflare Pages)

Схема: бэкенд **локально** + публичный туннель через **ngrok**; фронт деплоится на **Cloudflare Pages** (или Vercel/Netlify).

## 1. Локальный бэкенд

```bash
cd apps/api

# Единожды
cp .env.example .env
# В .env заполнить: DATABASE_URL, JWT_SECRET, TELEGRAM_BOT_TOKEN, SUMSUB_APP_TOKEN (опц.)
npm install
npx prisma db push          # создать/синхронизировать схему

# Каждый раз
sudo pg_ctlcluster 16 main start   # если PG остановлен
npm run dev                        # API на :3000
```

Проверка: `curl http://localhost:3000/api/health` → `{ "status": "ok" }`.

## 2. ngrok — публичный туннель

```bash
# https://ngrok.com/download  (бесплатный аккаунт, authtoken через once:
# ngrok config add-authtoken <YOUR_TOKEN>)
ngrok http 3000
```

Получишь URL вида `https://abcd-1234.ngrok-free.app`. Он будет работать пока процесс живёт. **Копируй — он понадобится фронту.**

> Free-план ngrok: URL меняется при каждом перезапуске. Для стабильного URL нужен Static Domain (тоже free, 1 шт на аккаунт) — настраивается в дашборде ngrok.

## 3. Фронт — Cloudflare Pages (бесплатно, стабильный URL)

### Вариант A: через Dashboard (проще)
1. <https://dash.cloudflare.com/> → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
2. Выбрать репозиторий `e53f-ns/cryptowallet`, ветку `claude/rightwallet-redesign-9wqvc`
3. Build settings:
   - **Framework preset**: `Vite`
   - **Build command**: `npm install && npm run build`
   - **Build output directory**: `dist`
   - **Root directory**: `frontend/tg-mini-app`
4. Environment variables:
   - `VITE_API_URL` = `https://<твой-ngrok>.ngrok-free.app/api`
5. **Save and Deploy** → через ~2 мин получишь URL `https://rightwallet.pages.dev`

### Вариант B: Wrangler CLI
```bash
npm i -g wrangler
cd frontend/tg-mini-app
VITE_API_URL=https://<ngrok>/api npm run build
wrangler pages deploy dist --project-name=rightwallet
```

### Альтернативы (те же шаги, другой провайдер)
- **Vercel**: Root `frontend/tg-mini-app`, Framework `Vite`, env `VITE_API_URL`
- **Netlify**: Base directory `frontend/tg-mini-app`, Build `npm run build`, Publish `dist`

## 4. Подключение к Telegram Bot

1. Открыть **@BotFather** в Telegram
2. `/mybots` → выбрать бота → **Bot Settings** → **Menu Button** → **Configure Menu Button**
3. Название: `Открыть RightWallet`
4. URL: `https://rightwallet.pages.dev` (или твой Cloudflare/Vercel URL)

Альтернативно — настроить **Web App** для `/start` через `/setmenubutton` или **Mini App** через `/newapp`.

## 5. Важно: CORS на бэке

У ngrok URL меняется → бэк должен разрешать все origins или *.ngrok-free.app.

В `apps/api/src/main.ts` проверить, что в CORS есть:
```ts
app.enableCors({
  origin: [
    'https://rightwallet.pages.dev',
    /\.pages\.dev$/,
    /\.ngrok-free\.app$/,
    /\.ngrok\.io$/,
  ],
  credentials: true,
});
```

## 6. Чеклист проверки в Telegram

Открыть бота, нажать Menu Button. Проверить:

- [ ] **Splash** (логотип + spinner) появляется, потом исчезает — значит auth прошёл
- [ ] **Онбординг** (5 экранов) показывается на первом запуске
- [ ] После онбординга в **localStorage** появляется `rw_onboarding_done=1`, `rw_pin_hash=<sha256>`
- [ ] **Главная**: имя из Telegram отображается правильно (не username, а first_name)
- [ ] **Пополнить → USDT**: адрес подгружается (не 401)
- [ ] **Копировать адрес** → внизу экрана появляется toast «Адрес скопирован»
- [ ] **Оплатить**: Scan QR открывает нативный Telegram-сканер, после сканирования → экран превью → кнопка «Оплатить» → **PinPad** → результат
- [ ] **Вывести**: форма → превью → PinPad (4 цифры) → processing → success
- [ ] **История**: скролл вниз подгружает ещё 20 транзакций (infinite scroll); pull-down сверху обновляет список
- [ ] **Профиль**: имя/username правильные; кнопка «Копировать» реферала → toast
- [ ] **KYC**: `/kyc` открывается, состояние отображается
- [ ] **Клавиатура**: при фокусе в input на странице вывода нижний floating nav скрывается

## 7. Если что-то не работает

| Симптом | Где смотреть |
|---|---|
| `Unauthorized` везде | В DevTools → Network: запрос `/auth/telegram` ушёл? В ответе `accessToken`? Токен сохранился в `localStorage.rw_access_token`? |
| Имя `Пользователь` вместо реального | `Telegram.WebApp.initDataUnsafe.user` пустой — значит Mini App открыт не из Telegram, а в браузере |
| `CORS error` | Бэк не пускает origin Cloudflare — обнови CORS в `apps/api/src/main.ts` |
| `net::ERR_CONNECTION_REFUSED` на `/api/*` | ngrok упал или `VITE_API_URL` в Cloudflare env указывает на старый ngrok URL |
| Белый экран при старте | F12 → Console — скорее всего TS/JS ошибка (редко после этого билда) |

## 8. Локальная проверка без Telegram

В корне фронта создать `.env.local`:
```
VITE_API_URL=http://localhost:3000/api
VITE_DEV_BYPASS_TELEGRAM_AUTH=true
```

`npm run dev` → откроется на `http://localhost:5173`, авторизация замокается. Сможешь кликать, но Telegram-специфичные фишки (QR popup, haptic) не сработают.
