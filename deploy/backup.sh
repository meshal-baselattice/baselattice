#!/usr/bin/env bash
# Daily database backup. Safe while the site is running (uses SQLite's online backup).
# Keeps the last 14 days in /var/backups/baselattice.
set -euo pipefail
DEST=/var/backups/baselattice
mkdir -p "$DEST"
STAMP=$(date +%Y-%m-%d)
cd /opt/baselattice
sudo -u baselattice node -e "
const Database = require('better-sqlite3');
new Database('data/baselattice.db', { readonly: true }).backup('/tmp/bl-backup.db').then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
"
mv /tmp/bl-backup.db "$DEST/baselattice-$STAMP.db"
chmod 600 "$DEST/baselattice-$STAMP.db"
find "$DEST" -name 'baselattice-*.db' -mtime +14 -delete
