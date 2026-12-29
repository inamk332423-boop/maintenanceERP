#!/usr/bin/env bash
# Update an Ubuntu install (Option B) to the version in this folder.  Records are never touched by the new code.
#   sudo bash deploy/update.sh
# What it does, in this order, and stops at the first problem:
#   1. counts the records now           2. copies the data folder and the whole MongoDB database (with photos)
#   3. keeps the old program files      4. installs the new ones and restarts
#   5. checks the server answers and still has at least as many records. If not, it puts the old program back.
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
ENVF=/etc/servicepro.env; APP=/opt/servicepro; PREV=/opt/servicepro-previous; BACK=/backups; PORT=8080
grep -q "^MONGODB_URL=." "$ENVF" || { echo "Add MONGODB_URL='<connection string>' to $ENVF first. The records in /var/lib/servicepro are copied into it on the first start."; exit 1; }
STAMP="$(date +%F-%H%M%S)"
health() { curl -fsS --max-time 5 "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true; }
records() { health | sed -n 's/.*"records":\([0-9][0-9]*\).*/\1/p'; }

BEFORE="$(records)"; BEFORE="${BEFORE:-0}"
echo "Records before the update: $BEFORE"

bash "$SRC/deploy/backup.sh" /var/lib/servicepro "$BACK"

# a full copy of the database, photos included. Restore with: mongorestore --uri="<url>" --gzip --archive=<file> --drop
if command -v mongodump >/dev/null 2>&1; then
  URL="$(grep '^MONGODB_URL=' "$ENVF" | head -1 | cut -d= -f2- | sed "s/^['\"]//; s/['\"]\$//")"
  mongodump --uri="$URL" --gzip --archive="$BACK/mongo-$STAMP.gz" --quiet || { echo "mongodump failed. Nothing was changed. Fix that first."; exit 1; }
  echo "Database copy saved: $BACK/mongo-$STAMP.gz"
  find "$BACK" -name 'mongo-*.gz' -mtime +30 -delete
elif [ "${SKIP_MONGODUMP:-}" = "1" ]; then
  echo "WARNING: no database copy was made (SKIP_MONGODUMP=1). Make sure your MongoDB host keeps its own backups."
else
  echo "mongodump is not installed, so there would be no copy of the database. Install MongoDB Database Tools (mongodb.com/docs/database-tools/installation),"
  echo "or, if your MongoDB host keeps backups you trust, run:  sudo SKIP_MONGODUMP=1 bash deploy/update.sh"; exit 1
fi

# keep the program that is running now, so it can be put back
rm -rf "$PREV"; cp -a "$APP" "$PREV"

cp -r "$SRC/index.html" "$SRC/server" "$APP/"
rm -rf "$APP/server/data"
(cd "$APP/server" && npm ci --omit=dev)
chown -R servicepro:servicepro "$APP"
systemctl restart servicepro

rollback() {
  echo "PROBLEM: $1"
  echo "Putting the previous program back. Your records were not changed."
  systemctl stop servicepro || true
  rm -rf "$APP"; cp -a "$PREV" "$APP"; chown -R servicepro:servicepro "$APP"
  systemctl start servicepro || true
  echo "Look at the cause with:  journalctl -u servicepro -n 80"
  exit 1
}

AFTER=""; for _ in $(seq 1 20); do sleep 1; AFTER="$(records)"; [ -n "$AFTER" ] && break; done
[ -n "$AFTER" ] || rollback "the new server did not answer within 20 seconds."
echo "Records after the update:  $AFTER"
[ "$AFTER" -ge "$BEFORE" ] || rollback "the server has fewer records than before ($AFTER instead of $BEFORE)."
systemctl is-active servicepro && health && echo
echo "Done. The previous program is kept in $PREV and the database copy in $BACK."
