#!/usr/bin/env bash
# Run on your laptop from the project folder:  bash deploy/package.sh
# Makes baselattice.tar.gz with only what the server needs. No secrets, no data.
set -euo pipefail
cd "$(dirname "$0")/.."
tar --exclude node_modules --exclude data --exclude .env --exclude godaddy \
    --exclude brand-source --exclude '*.tar.gz' --exclude .DS_Store \
    -czf baselattice.tar.gz -s ',^\.,baselattice,' . 2>/dev/null \
  || tar --exclude node_modules --exclude data --exclude .env --exclude godaddy \
    --exclude brand-source --exclude '*.tar.gz' --exclude .DS_Store \
    --transform 's,^\.,baselattice,' -czf baselattice.tar.gz .
echo "Created baselattice.tar.gz ($(du -h baselattice.tar.gz | cut -f1))"
tar -tzf baselattice.tar.gz | grep -E '(^|/)\.env$|/data/' && { echo 'ERROR: secrets or data in package'; exit 1; } || echo 'Checked: no .env or data inside.'
