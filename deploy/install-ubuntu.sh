#!/usr/bin/env bash
# One-step install on a fresh Ubuntu/Debian server. Run as root from the folder that contains index.html and server/ :
#   sudo DOMAIN=servicepro.yourcompany.com ADMIN_PASSWORD='a-long-password' MONGODB_URL='mongodb+srv://...' bash deploy/install-ubuntu.sh
set -euo pipefail
: "${DOMAIN:?Set DOMAIN, for example DOMAIN=servicepro.yourcompany.com}"
: "${ADMIN_PASSWORD:?Set ADMIN_PASSWORD to a long password}"
: "${MONGODB_URL:?Set MONGODB_URL to the MongoDB connection string}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
apt-get update
apt-get install -y curl debian-keyring debian-archive-keyring apt-transport-https gnupg
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
  apt-get update && apt-get install -y caddy
fi
id servicepro >/dev/null 2>&1 || useradd --system --home /opt/servicepro --shell /usr/sbin/nologin servicepro
mkdir -p /opt/servicepro /var/lib/servicepro
cp -r "$SRC/index.html" "$SRC/server" /opt/servicepro/
(cd /opt/servicepro/server && npm ci --omit=dev)
chown -R servicepro:servicepro /opt/servicepro /var/lib/servicepro
umask 077
cat > /etc/servicepro.env <<ENV
PORT=8080
HOST=127.0.0.1
DATA_DIR=/var/lib/servicepro
WEB_DIR=/opt/servicepro
TRUST_PROXY=1
HTTPS=1
ADMIN_PASSWORD=$ADMIN_PASSWORD
MONGODB_URL='$MONGODB_URL'
MONGODB_DB=${MONGODB_DB:-}
ANTHROPIC_API_KEY='${ANTHROPIC_API_KEY:-}'
ANTHROPIC_MODEL=${ANTHROPIC_MODEL:-}
PUSH_CONTACT=${PUSH_CONTACT:-mailto:admin@$DOMAIN}
BACKUP_HOUR=${BACKUP_HOUR:-}
BACKUP_KEEP=${BACKUP_KEEP:-}
BACKUP_COPY_TO=${BACKUP_COPY_TO:-}
ENV
cp "$SRC/deploy/servicepro.service" /etc/systemd/system/servicepro.service
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	encode gzip
	request_body {
		max_size 100MB
	}
	reverse_proxy 127.0.0.1:8080 {
		flush_interval -1
	}
}
CADDY
systemctl daemon-reload
systemctl enable --now servicepro
systemctl restart caddy
ufw status 2>/dev/null | grep -q "Status: active" && { ufw allow 80/tcp; ufw allow 443/tcp; } || true
sleep 3
bash "$SRC/deploy/check.sh" "https://$DOMAIN" || echo "The check did not pass yet. If the domain was just set up, wait a few minutes for the certificate and run: bash deploy/check.sh https://$DOMAIN"
echo "Done. Open https://$DOMAIN and sign in as admin. Records are kept in MongoDB; keys, portal settings and daily copies are in /var/lib/servicepro (back up both)."
