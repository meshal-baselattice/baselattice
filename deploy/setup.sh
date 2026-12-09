#!/usr/bin/env bash
# One-time server setup for a fresh Ubuntu 24.04 Lightsail server.
# Run on the server:  sudo bash /tmp/baselattice/deploy/setup.sh
# Safe to run again for updates: it keeps the existing .env and database.
set -euo pipefail
SRC=/tmp/baselattice
APP=/opt/baselattice

echo "== 1/6 System packages"
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https build-essential python3 sqlite3 rsync

echo "== 2/6 Node.js 22"
if ! command -v node >/dev/null || ! node -v | grep -q '^v22'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "== 3/6 Caddy (HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

echo "== 4/6 App files"
id baselattice >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin baselattice
mkdir -p "$APP/data"
rsync -a --delete --exclude data --exclude .env --exclude node_modules "$SRC/" "$APP/"
cd "$APP"
npm ci --omit=dev
if [ ! -f "$APP/.env" ]; then
  cp deploy/env.production.example .env
  echo "!! Created $APP/.env from the template. Fill it in, then run this script again."
fi
chown -R baselattice:baselattice "$APP"
chmod 600 "$APP/.env"

echo "== 5/6 Services"
cp deploy/baselattice.service /etc/systemd/system/baselattice.service
cp deploy/Caddyfile /etc/caddy/Caddyfile
cp deploy/backup.sh /usr/local/bin/baselattice-backup && chmod 755 /usr/local/bin/baselattice-backup
echo '30 2 * * * root /usr/local/bin/baselattice-backup' > /etc/cron.d/baselattice-backup
systemctl daemon-reload
systemctl enable baselattice caddy
if grep -q '^ADMIN_PASSWORD=.\+' .env && grep -q '^SESSION_SECRET=.\+' .env; then
  systemctl restart baselattice
  systemctl reload caddy || systemctl restart caddy
else
  echo "!! .env is not filled in yet, so the site was not started."
fi

echo "== 6/6 Status"
sleep 2
systemctl --no-pager --lines=5 status baselattice || true
echo "Done. Logs:  sudo journalctl -u baselattice -f"
