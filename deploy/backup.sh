#!/usr/bin/env bash
# Copy the whole data folder (records, photos, accounts) to a dated archive. Put it in cron, e.g. every night:
#   0 2 * * *  /opt/servicepro/deploy/backup.sh /var/lib/servicepro /backups
set -euo pipefail
SRC="${1:-/var/lib/servicepro}"; DEST="${2:-/backups}"
mkdir -p "$DEST"
tar -czf "$DEST/servicepro-$(date +%F).tar.gz" -C "$SRC" --exclude=backups .
find "$DEST" -name 'servicepro-*.tar.gz' -mtime +30 -delete
echo "Backup saved in $DEST. Copy it to another machine or cloud storage as well."
