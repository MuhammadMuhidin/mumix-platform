#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
phase_product=booking
source ../../.github/scripts/run-product-phases.sh
load_booking() {
  envfile="$phase_root/stack.env"
  [[ -f $envfile && -f $phase_root/metadata ]] || return 1
  mapfile -t metadata < "$phase_root/metadata" || return 1
  [[ ${#metadata[@]} -eq 4 ]] || return 1
  project=${metadata[0]}
  db=${metadata[1]}
  revision=${metadata[2]}
  port=${metadata[3]}
  [[ $project =~ ^booking-test-[a-f0-9]{12}$ && $db == "booking_test_${project#booking-test-}" ]] || return 1
  [[ $revision == "$(git rev-parse HEAD)" ]] || return 1
  [[ $port =~ ^[0-9]+$ ]] && (( port >= 1024 && port <= 65535 && port != 3150 )) || return 1
  while IFS='=' read -r key _; do unset "$key"; done <"$envfile"
  while IFS= read -r key; do unset "$key"; done < <(compgen -A variable COMPOSE_ || true)
}
dc(){ docker compose --env-file "$envfile" -p "$project" -f docker-compose.yml "$@"; }
phase_preflight() {
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo 'Node 24 required'; exit 2; }
[[ -z "$(git status --porcelain -- . ../../infra/deploy ../../Makefile)" ]] || { echo 'Clean checkout required'; exit 2; }
docker info >/dev/null
docker compose version
umask 077
envfile="$phase_root/stack.env"
: > "$envfile"
suffix=$(node -p 'require("node:crypto").randomBytes(6).toString("hex")')
project="booking-test-$suffix"
db="booking_test_$suffix"
revision=$(git rev-parse HEAD)
port=${BOOKING_TEST_PORT:-3151}
[[ "$port" =~ ^[0-9]+$ ]] && (( port >= 1024 && port <= 65535 && port != 3150 ))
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
printf '%s\n' "$project" "$db" "$revision" "$port" > "$phase_root/metadata"
}
phase_install() {
npm ci
}
phase_lint() {
npm run lint
}
phase_typecheck() {
npm run typecheck
}
phase_unit() {
python3 -B infra/test-ops.py
npm test
}
phase_build() {
load_booking
npm run build
dc --profile provision config --quiet
dc --profile provision build frontend migrate
}
phase_integration() {
load_booking
touch "$phase_root/owned"
dc up -d --no-build --wait postgres minio scanner
dc --profile provision run --rm -T --no-deps storage-init
dc --profile provision run --rm -T --no-deps migrate
# Running again must preserve the migration history and succeed.
dc --profile provision run --rm -T --no-deps migrate
# Bootstrap before integration fixtures create other admins; the bootstrap is intentionally idempotent.
fixture_password=$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')
printf '%s\n' "$fixture_password" > "$phase_root/admin-password"
if [[ ${GITHUB_ACTIONS:-} == true ]]; then echo "::add-mask::$fixture_password"; fi
printf '%s\n' "$fixture_password" | dc --profile provision run --rm -T --no-deps migrate scripts/admin.mjs fixture-admin
runtime_password=$(sed -n 's/^RUNTIME_PASSWORD=//p' "$envfile")
dc --profile provision run --rm -T --no-deps -e BOOKING_TEST_ONLY=1 -e "BOOKING_TEST_DATABASE_URL=postgresql://booking_runtime:$runtime_password@booking-postgres:5432/$db" migrate --test --test-concurrency=1 tests/integration/booking.test.mjs
dc up -d --no-build --wait --wait-timeout 240 frontend
curl --fail --silent --show-error "http://127.0.0.1:$port/api/health"
}
phase_e2e() {
load_booking
fixture_password=$(cat "$phase_root/admin-password")
if [[ ${GITHUB_ACTIONS:-} == true ]]; then echo "::add-mask::$fixture_password"; fi
npx playwright install --with-deps chromium
(
 export BOOKING_TEST_ONLY=1 BOOKING_TEST_ORIGIN="http://127.0.0.1:$port"
 export BOOKING_TEST_ADMIN_PASSWORD="$fixture_password" BOOKING_TEST_ADMIN_STATE="$phase_root/admin-session.json"
 trap 'rm -f -- "$BOOKING_TEST_ADMIN_STATE" "$phase_root/admin-password"' EXIT
 umask 077
 node --input-type=module <<'JS'
import {request} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
const origin=process.env.BOOKING_TEST_ORIGIN;
const client=await request.newContext({baseURL:origin,extraHTTPHeaders:{Origin:origin}});
try {
  const response=await client.post('/api/login',{data:{username:'fixture-admin',password:process.env.BOOKING_TEST_ADMIN_PASSWORD}});
  if(!response.ok())throw Error('Booking E2E fixture login failed (HTTP '+response.status()+')');
  const state=await client.storageState();
  if(!state.cookies.some(c=>c.name==='mumix_booking_session'&&c.httpOnly))throw Error('Booking E2E fixture session missing');
  await writeFile(process.env.BOOKING_TEST_ADMIN_STATE,JSON.stringify(state),{mode:0o600,flag:'wx'});
} finally {
  await client.dispose();
}
JS
 npm run test:e2e
)
unset fixture_password
}
phase_dependency() {
npm audit --audit-level=high
}
phase_source() {
bash ../../.github/scripts/scan-source.sh booking
}
phase_image() {
load_booking
image_list=$(dc --profile provision config --images | sort -u)
mapfile -t images <<<"$image_list"
[[ ${#images[@]} -eq 5 ]]
bash ../../.github/scripts/scan-images.sh "${images[@]}"
dc --profile provision down --volumes --remove-orphans
rm -f "$phase_root/owned"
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
}
phase_cleanup() {
if [[ -f $phase_root/owned ]]; then
  load_booking || return 1
  dc --profile provision down --volumes --remove-orphans
fi
}
run_product_phases "$@"
