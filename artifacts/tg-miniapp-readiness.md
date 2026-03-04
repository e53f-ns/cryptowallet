# Telegram Mini App readiness

## InitData validation proof

### Positive (valid initData)
- Script: `npm run tg:smoke`
- Expected: `✅ valid initData accepted`

### Negative (tampered hash)
- Script: `npm run tg:smoke`
- Expected: `✅ tampered hash rejected (HASH_MISMATCH)`

### Negative (stale auth_date)
- Script: `npm run tg:smoke`
- Expected: `✅ stale auth_date rejected (AUTH_DATE_EXPIRED)`

## TraceId logging location
- File: `apps/api/src/auth/auth.service.ts`
- Logs:
  - success: `[trace:<id>] telegram auth accepted...`
  - failure: `[trace:<id>] telegram initData rejected: <reason>`

## Telegram device QA evidence

> Physical Telegram app capture required. Emulators/browser are not accepted for this proof.

Required files:
- `artifacts/tg-ios-qr-scan.mp4` (or `.gif`)
- `artifacts/tg-android-qr-scan.mp4` (or `.gif`)

Device matrix:
| Platform | Device model | Telegram version | QR scan in Mini App | Notes |
|---|---|---|---|---|
| iOS | TODO | TODO | TODO | TODO |
| Android | TODO | TODO | TODO | TODO |
