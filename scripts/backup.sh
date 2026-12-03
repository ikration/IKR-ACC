#!/usr/bin/env bash
# Daily PostgreSQL backup. Use from cron if you prefer it to the built-in scheduler:
#   15 2 * * * cd /opt/ikr-acc && ./scripts/backup.sh >> backups/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
DIR="${BACKUP_DIR:-./backups}"; KEEP="${BACKUP_KEEP_DAYS:-30}"
mkdir -p "$DIR"
F="$DIR/ikracc-$(date +%F).dump"
pg_dump --format=custom --file="$F.part" "$DATABASE_URL" && mv "$F.part" "$F"
find "$DIR" -name 'ikracc-*.dump' -mtime +"$KEEP" -delete
echo "backup written: $F"
# Restore: pg_restore --clean --if-exists -d "$DATABASE_URL" "$F"
