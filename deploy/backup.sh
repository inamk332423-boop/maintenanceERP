#!/usr/bin/env bash
# Copy the data folder (keys, portal settings, daily copies of records and accounts) to a dated archive.
# Photos are only in MongoDB: back that up as well (mongodump, or your MongoDB host's backups).
# Put it in cron, e.g. every night:
#   0 2 * * *  /opt/servicepro/deploy/backup.sh /var/lib/servicepro /backups
set -euo pipefail
SRC="${1:-/var/lib/servicepro}"; DEST="${2:-/backups}"
mkdir -p "$DEST"
tar -czf "$DEST/servicepro-$(date +%F).tar.gz" -C "$SRC" --exclude=backups .
find "$DEST" -name 'servicepro-*.tar.gz' -mtime +30 -delete
echo "Backup saved in $DEST. Copy it to another machine or cloud storage as well."
