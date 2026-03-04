# P0-2 AdminGuard + RBAC proof

## Security guarantees
1. All `/api/admin/*` endpoints require JWT auth + role=admin.
2. Admin role is read from auth context (`req.user.role`) only.
3. Financial manual ops (`mark-settled`, `reverse`) write audit with `adminId + traceId + reason`.

## Unit proof
```bash
cd /Users/e53f/.openclaw/workspace/cryptowallet
npm run admin:rbac:unit
```
Expected: `Admin RBAC unit: PASS`

## Runtime proof via curl

### Non-admin token -> 403
```bash
curl -i http://localhost:3000/api/admin/reconciliation/report \
  -H "Authorization: Bearer <USER_TOKEN_WITH_role_user>"
```
Expected: `403 Forbidden`

### Admin token -> 200
```bash
curl -i http://localhost:3000/api/admin/reconciliation/report \
  -H "Authorization: Bearer <USER_TOKEN_WITH_role_admin>"
```
Expected: `200 OK`

## Financial ops audit fields
- endpoint: `POST /api/admin/payments/:id/mark-settled`
- endpoint: `POST /api/admin/payments/:id/reverse`
- audit payload includes: `adminId`, `traceId`, `reason`
