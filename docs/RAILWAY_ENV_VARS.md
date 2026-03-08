# Railway Environment Variables

Variables to configure in the Railway dashboard for each service.

## Backend (API)

| Variable | Value / Source |
|---|---|
| `DATABASE_URL` | Auto-provided by Railway Postgres plugin |
| `REDIS_URL` | Auto-provided by Railway Redis plugin |
| `JWT_SECRET` | Generate: `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | Generate: `openssl rand -base64 32` |
| `TELEGRAM_BOT_TOKEN` | From @BotFather |
| `TELEGRAM_BOT_USERNAME` | Your bot username |
| `TRON_NETWORK` | `mainnet` |
| `TRON_API_KEY` | From TronGrid |
| `TON_NETWORK` | `mainnet` |
| `TON_API_KEY` | From TONCenter |
| `SUMSUB_APP_TOKEN` | From Sumsub dashboard |
| `SUMSUB_SECRET_KEY` | From Sumsub dashboard |
| `SUMSUB_LEVEL_NAME` | `basic-kyc-level` |
| `SUMSUB_WEBHOOK_SECRET` | From Sumsub dashboard |
| `BINANCE_API_KEY` | From Binance |
| `BINANCE_API_SECRET` | From Binance |
| `VAULT_ADDR` | Vault server URL |
| `VAULT_TOKEN` | Vault access token |
| `FRONTEND_URL` | URL of the frontend on Railway |
| `CORS_ORIGIN` | Same as `FRONTEND_URL` |
| `NODE_ENV` | `production` |
| `PORT` | `3000` |

## Frontend (Telegram Mini App)

| Variable | Value / Source |
|---|---|
| `VITE_API_URL` | `https://[your-backend].railway.app` |
