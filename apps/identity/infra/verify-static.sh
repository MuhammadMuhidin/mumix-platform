#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -B infra/check-realm.py
python3 -B -m unittest discover -s infra -p 'test_*.py'
python3 -m py_compile infra/ops.py infra/operator_account.py
for script in infra/bootstrap.sh infra/backup.sh; do bash -n "$script"; done
node --check portal/server.mjs
node --check portal/keycloak.integration.mjs
node --check portal/products.e2e.mjs
node --check portal/verify-staging-subject.mjs
node --test portal/test.mjs
# Render the staging Compose contract without actual credentials or Docker mutations.
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
chmod 600 "$tmp"
python3 - "$tmp" <<'PY'
import secrets,sys
from pathlib import Path
text=Path(".env.example").read_text().replace("IDENTITY_DB_PASSWORD=\n","IDENTITY_DB_PASSWORD="+secrets.token_hex(32)+"\n")
Path(sys.argv[1]).write_text(text+"PORTAL_CLIENT_SECRET="+secrets.token_urlsafe(32)+"\nPORTAL_STATE_KEY="+secrets.token_hex(32)+"\n")
PY
docker compose --env-file "$tmp" -f docker-compose.yml -f docker-compose.portal.yml config --quiet
echo 'Static gate only; real TLS/OIDC/MFA/restore acceptance is separate.'
