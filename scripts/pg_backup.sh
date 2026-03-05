#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
# pg_backup.sh — automated PostgreSQL backup with retention
#
# Usage:
#   ./scripts/pg_backup.sh              # manual run
#   BACKUP_DIR=/mnt/s3 ./scripts/pg_backup.sh  # custom dir
#
# Cron (daily 03:00):
#   0 3 * * * /path/to/cryptowallet/scripts/pg_backup.sh >> /var/log/pg_backup.log 2>&1
# ──────────────────────────────────────────────────────────────
set -euo pipefail

# ── Config (override via env) ─────────────────────────────────
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cryptowallet}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5433}"
DB_NAME="${DB_NAME:-cryptowallet}"
DB_USER="${DB_USER:-cw_user}"
# Password: export PGPASSWORD or use .pgpass

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/cryptowallet_${TIMESTAMP}.sql.gz"

# ── Pre-flight ────────────────────────────────────────────────
if [ -z "${PGPASSWORD:-}" ]; then
  echo "[WARN] PGPASSWORD is not set — relying on .pgpass or peer auth"
fi

mkdir -p "${BACKUP_DIR}"

# ── Dump ──────────────────────────────────────────────────────
echo "[$(date -Iseconds)] Starting backup → ${BACKUP_FILE}"

pg_dump \
  --host="${DB_HOST}" \
  --port="${DB_PORT}" \
  --username="${DB_USER}" \
  --dbname="${DB_NAME}" \
  --format=plain \
  --no-owner \
  --no-privileges \
  --clean \
  --if-exists \
  | gzip > "${BACKUP_FILE}"

BACKUP_SIZE="$(du -h "${BACKUP_FILE}" | cut -f1)"
echo "[$(date -Iseconds)] Backup complete: ${BACKUP_FILE} (${BACKUP_SIZE})"

# ── Retention ─────────────────────────────────────────────────
DELETED=0
while IFS= read -r old_file; do
  rm -f "${old_file}"
  DELETED=$((DELETED + 1))
done < <(find "${BACKUP_DIR}" -name "cryptowallet_*.sql.gz" -type f -mtime +${RETENTION_DAYS})

echo "[$(date -Iseconds)] Retention: deleted ${DELETED} backups older than ${RETENTION_DAYS} days"

# ── Verify ────────────────────────────────────────────────────
# Quick integrity check: gzip can decompress without errors
if gzip -t "${BACKUP_FILE}" 2>/dev/null; then
  echo "[$(date -Iseconds)] Integrity check: OK"
else
  echo "[$(date -Iseconds)] ERROR: backup file is corrupt!" >&2
  exit 1
fi

echo "[$(date -Iseconds)] Done."
