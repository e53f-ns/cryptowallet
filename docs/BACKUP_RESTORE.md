# PostgreSQL Backup & Restore

## Automated Backup

Daily backups are handled by `scripts/pg_backup.sh` via cron.

### Setup

```bash
# 1. Make script executable (already done)
chmod +x scripts/pg_backup.sh

# 2. Create backup directory
sudo mkdir -p /var/backups/cryptowallet
sudo chown $(whoami) /var/backups/cryptowallet

# 3. Add cron job (daily at 03:00)
(crontab -l 2>/dev/null; echo "0 3 * * * PGPASSWORD=\$DB_PASSWORD /path/to/cryptowallet/scripts/pg_backup.sh >> /var/log/pg_backup.log 2>&1") | crontab -
```

### Configuration (environment variables)

| Variable        | Default                    | Description             |
|-----------------|----------------------------|-------------------------|
| `BACKUP_DIR`    | `/var/backups/cryptowallet` | Where dumps are stored  |
| `RETENTION_DAYS`| `7`                        | Days to keep old dumps  |
| `DB_HOST`       | `localhost`                | PostgreSQL host         |
| `DB_PORT`       | `5433`                     | PostgreSQL port         |
| `DB_NAME`       | `cryptowallet`             | Database name           |
| `DB_USER`       | `cw_user`                  | Database user           |
| `PGPASSWORD`    | —                          | Database password       |

### Backup file format

```
/var/backups/cryptowallet/cryptowallet_20260305_030000.sql.gz
```

Plain SQL dump, gzipped. Files older than `RETENTION_DAYS` are deleted automatically.

---

## Restore

### Full restore (replaces all data)

```bash
# 1. Stop the application to prevent writes
docker compose stop   # or: systemctl stop cryptowallet

# 2. Pick the backup to restore
ls -lt /var/backups/cryptowallet/
BACKUP=/var/backups/cryptowallet/cryptowallet_20260305_030000.sql.gz

# 3. Restore into PostgreSQL
gunzip -c "$BACKUP" | psql \
  --host=localhost \
  --port=5433 \
  --username=cw_user \
  --dbname=cryptowallet

# 4. Re-run Prisma migrations (in case schema drifted)
npm run db:migrate

# 5. Restart the application
docker compose up -d   # or: systemctl start cryptowallet
```

### Restore into a fresh database

```bash
# Create the database first
createdb \
  --host=localhost --port=5433 --username=cw_user \
  cryptowallet_restored

# Restore
gunzip -c "$BACKUP" | psql \
  --host=localhost --port=5433 --username=cw_user \
  --dbname=cryptowallet_restored
```

### Restore a single table

```bash
# Extract only the AuditEvent table from the dump
gunzip -c "$BACKUP" \
  | sed -n '/^-- Data for Name: AuditEvent/,/^-- Data for Name:/p' \
  | psql --host=localhost --port=5433 --username=cw_user --dbname=cryptowallet
```

### Docker-specific restore

If PostgreSQL runs inside Docker Compose:

```bash
# Restore through the running container
gunzip -c "$BACKUP" | docker compose exec -T postgres \
  psql -U cw_user -d cryptowallet
```

---

## Verify a backup

```bash
# Integrity check (gzip)
gzip -t /var/backups/cryptowallet/cryptowallet_20260305_030000.sql.gz && echo OK

# Content check (list tables)
gunzip -c "$BACKUP" | grep "^CREATE TABLE" | head -20
```

---

## Production recommendations

- Copy backups off-host (S3, GCS) — a local disk failure loses both data and backups.
- Monitor the cron job: alert if no new backup appears within 25 hours.
- Test restore monthly on a staging database.
- For point-in-time recovery, enable WAL archiving (`archive_mode = on` in `postgresql.conf`).
