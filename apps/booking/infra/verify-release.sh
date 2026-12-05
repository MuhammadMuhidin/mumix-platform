#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage(){ printf '\n=== %s ===\n' "$1"; }
stage '01 · Preflight'
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo 'Node 24 required'; exit 2; }
[[ -z "$(git status --porcelain -- . ../../infra/deploy ../../Makefile)" ]] || { echo 'Clean checkout required'; exit 2; }
docker info >/dev/null
docker compose version
umask 077
envfile=$(mktemp)
suffix=$(node -p 'require("node:crypto").randomBytes(6).toString("hex")')
project="booking-test-$suffix"
db="booking_test_$suffix"
revision=$(git rev-parse HEAD)
port=${BOOKING_TEST_PORT:-3151}
[[ "$port" =~ ^[0-9]+$ ]] && (( port >= 1024 && port <= 65535 && port != 3150 ))
owned=0
dc(){ docker compose --env-file "$envfile" -p "$project" -f docker-compose.yml "$@"; }
finish(){ code=$?; trap - EXIT; if (( owned )); then dc --profile provision down --volumes --remove-orphans || code=1; fi; rm -f "$envfile"; exit "$code"; }
trap finish EXIT
[[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")" && -z "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ]]
for key in POSTGRES_PASSWORD MIGRATOR_PASSWORD RUNTIME_PASSWORD MINIO_ROOT_PASSWORD STORAGE_PASSWORD BOOKING_TOKEN_SECRET; do
 printf '%s=%s\n' "$key" "$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')" >>"$envfile"
done
cat >>"$envfile" <<EOF
BOOKING_REVISION=$revision
BOOKING_DB_NAME=$db
APP_ORIGIN=http://127.0.0.1:$port
APP_PORT=$port
WHATSAPP_NUMBER=
APP_CPUS=1
APP_MEMORY=768m
DB_CPUS=0.5
DB_MEMORY=512m
STORAGE_CPUS=0.5
STORAGE_MEMORY=512m
SCANNER_CPUS=1
SCANNER_MEMORY=2g
EOF
# Compose interpolation must not inherit production credentials or overrides.
while IFS='=' read -r key _; do unset "$key"; done <"$envfile"
while IFS= read -r key; do unset "$key"; done < <(compgen -A variable COMPOSE_ || true)
stage '02 · Install locked dependencies'
npm ci
stage '03 · Static checks'
npm run lint
npm run typecheck
stage '04 · Unit test'
python3 -B infra/test-ops.py
npm test
stage '05 · Production build'
npm run build
dc --profile provision config --quiet
dc --profile provision build frontend migrate
stage '06 · Database and service integration'
owned=1
dc up -d --no-build --wait postgres minio scanner
dc --profile provision run --rm -T --no-deps storage-init
dc --profile provision run --rm -T --no-deps migrate
# Running again must preserve the migration history and succeed.
dc --profile provision run --rm -T --no-deps migrate
runtime_password=$(sed -n 's/^RUNTIME_PASSWORD=//p' "$envfile")
dc --profile provision run --rm -T --no-deps -e BOOKING_TEST_ONLY=1 -e "BOOKING_TEST_DATABASE_URL=postgresql://booking_runtime:$runtime_password@booking-postgres:5432/$db" migrate --test --test-concurrency=1 tests/integration/booking.test.mjs
# Bootstrap only the disposable test stack; password stays on stdin.
fixture_password=$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')
printf '%s\n' "$fixture_password" | dc --profile provision run --rm -T --no-deps migrate scripts/admin.mjs fixture-admin
dc up -d --no-build --wait --wait-timeout 240 frontend
curl --fail --silent --show-error "http://127.0.0.1:$port/api/health"
stage '07 · Browser E2E'
npx playwright install --with-deps chromium
BOOKING_TEST_ONLY=1 BOOKING_TEST_ORIGIN="http://127.0.0.1:$port" BOOKING_TEST_ADMIN_PASSWORD="$fixture_password" npm run test:e2e
unset fixture_password
stage '08 · Security gate'
npm audit --audit-level=high
bash ../../.github/scripts/scan-source.sh booking
image_list=$(dc --profile provision config --images | sort -u)
mapfile -t images <<<"$image_list"
[[ ${#images[@]} -eq 5 ]]
bash ../../.github/scripts/scan-images.sh "${images[@]}"
dc --profile provision down --volumes --remove-orphans
owned=0
# Only successful gates produce an attestation for the exact checkout.
python3 - "$revision" <<'PY'
import hashlib,json,sys,os
from pathlib import Path
p=Path(".state/booking");p.mkdir(parents=True,exist_ok=True)
assert not p.is_symlink() and not p.parent.is_symlink() and p.stat().st_mode & 0o077 == 0
data={"revision":sys.argv[1],"result":"pass","schema":{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(Path("db/migrations").glob("*.sql"))}}
tmp=p/"verification.tmp"
fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,"w") as f: json.dump(data,f)
os.replace(tmp,p/"verification.json")
PY
echo 'Automated gates passed. Manual acceptance/security/restore gates are still required.'
