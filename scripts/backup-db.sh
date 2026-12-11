#!/usr/bin/env bash
set -Eeuo pipefail

# Opryn daily PostgreSQL backup (docs/TRD.MD §8).
#
# Install on the VPS with cron, for example:
#   15 2 * * * cd /opt/opryn && ./scripts/backup-db.sh >> /var/log/opryn-backup.log 2>&1
#
# Optional environment overrides:
#   COMPOSE_FILE       (default docker-compose.prod.yml)
#   POSTGRES_SERVICE   (default postgres)
#   BACKUP_DIR         (default /var/backups/opryn)
#   RETENTION_DAYS     (default 14)
#   POSTGRES_USER, POSTGRES_DB

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/opryn}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
POSTGRES_USER="${POSTGRES_USER:-opryn}"
POSTGRES_DB="${POSTGRES_DB:-opryn}"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="$BACKUP_DIR/opryn-$stamp.sql.gz"
temp="$target.tmp"

mkdir -p "$BACKUP_DIR"
echo "[$(date -u +%FT%TZ)] Dumping $POSTGRES_DB from the $POSTGRES_SERVICE container"

# -T avoids a TTY, so the dump can be piped straight into gzip.
docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" \
  pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  | gzip -9 >"$temp"

# An empty or corrupt dump is a failed backup, not a backup.
if [ ! -s "$temp" ] || ! gzip -t "$temp"; then
  echo "Backup FAILED: empty or corrupt dump" >&2
  rm -f "$temp"
  exit 1
fi

mv "$temp" "$target"
echo "[$(date -u +%FT%TZ)] Backup written: $target ($(du -h "$target" | cut -f1))"

# Rotation: delete dumps older than RETENTION_DAYS.
find "$BACKUP_DIR" -maxdepth 1 -name 'opryn-*.sql.gz' -type f -mtime +"$RETENTION_DAYS" -print -delete
