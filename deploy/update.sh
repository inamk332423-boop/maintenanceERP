#!/usr/bin/env bash
# Update an Ubuntu install (Option B) to the version in this folder. Records are not touched; a copy is taken first.
#   sudo bash deploy/update.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
grep -q "^MONGODB_URL=." /etc/servicepro.env || { echo "Add MONGODB_URL='<connection string>' to /etc/servicepro.env first. The records in /var/lib/servicepro are copied into it on the first start."; exit 1; }
bash "$SRC/deploy/backup.sh" /var/lib/servicepro /backups
cp -r "$SRC/index.html" "$SRC/server" /opt/servicepro/
rm -rf /opt/servicepro/server/data
(cd /opt/servicepro/server && npm ci --omit=dev)
chown -R servicepro:servicepro /opt/servicepro
systemctl restart servicepro
sleep 2
systemctl is-active servicepro && curl -fsS http://127.0.0.1:8080/api/health && echo
