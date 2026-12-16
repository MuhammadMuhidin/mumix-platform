#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
phase_product=laundry
source ../../.github/scripts/run-product-phases.sh
load_laundry() {
  envfile="$phase_root/stack.env"
  [[ -f $envfile && -f $phase_root/metadata ]] || return 1
  mapfile -t metadata < "$phase_root/metadata" || return 1
  [[ ${#metadata[@]} -eq 4 ]] || return 1
  project=${metadata[0]}
  db=${metadata[1]}
  revision=${metadata[2]}
  port=${metadata[3]}
  [[ $project =~ ^laundry-test-[a-f0-9]{12}$ && $db == "laundry_test_${project#laundry-test-}" ]] || return 1
  [[ $revision == "$(git rev-parse HEAD)" ]] || return 1
  [[ $port =~ ^[0-9]+$ ]] && (( port >= 1024 && port <= 65535 && port != 3170 )) || return 1
  while IFS='=' read -r key _; do unset "$key"; done <"$envfile"
  while IFS= read -r key; do unset "$key"; done < <(compgen -A variable COMPOSE_ || true)
}
dc(){ COMPOSE_PROJECT_NAME="$project" SHARED_SCANNER_NETWORK="${MUMIX_CI_SCANNER_NETWORK:-shared-dev_scanner}" MUMIX_SMTP_DIRECTORY="$phase_root" docker compose --env-file "$envfile" -p "$project" -f docker-compose.yml "$@"; }
phase_preflight() {
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo 'Node 24 required'; exit 2; }
[[ -z "$(git status --porcelain -- . ../../infra/deploy ../../Makefile)" ]] || { echo 'Clean checkout required'; exit 2; }
docker info >/dev/null
docker compose version
umask 077
envfile="$phase_root/stack.env"
: > "$envfile"
printf 'SMTP_OUTBOX_KEY=%s\n' "$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')" > "$phase_root/.env.smtp.laundry"
suffix=$(node -p 'require("node:crypto").randomBytes(6).toString("hex")')
project="laundry-test-$suffix"
db="laundry_test_$suffix"
revision=$(git rev-parse HEAD)
port=${PRODUCT_TEST_PORT:-3171}
[[ "$port" =~ ^[0-9]+$ ]] && (( port >= 1024 && port <= 65535 && port != 3170 ))
[[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")" && -z "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ]]
for key in POSTGRES_PASSWORD MIGRATOR_PASSWORD CONTROL_PASSWORD TENANT_PASSWORD PRIVATE_TOKEN_SECRET; do
 printf '%s=%s\n' "$key" "$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')" >>"$envfile"
done
cat >>"$envfile" <<EOF
PRODUCT_REVISION=$revision
PRODUCT_DB_NAME=$db
APP_ORIGIN=http://127.0.0.1:$port
APP_PORT=$port
WHATSAPP_NUMBER=
FRONTEND_CPUS=1
FRONTEND_MEMORY=768m
POSTGRES_CPUS=0.5
POSTGRES_MEMORY=512m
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
npm test
}
phase_build() {
load_laundry
dc --profile provision config --quiet
dc --profile provision build postgres frontend migrate
}
phase_integration() {
load_laundry
touch "$phase_root/owned"
dc up -d --no-build --wait --wait-timeout 420 postgres
dc exec -T postgres sh -s -- "$project-postgres" "$db" laundry_migrator MIGRATOR_PASSWORD laundry_control CONTROL_PASSWORD laundry_tenant TENANT_PASSWORD < ../../infra/docker/verify-postgres-roles.sh
dc --profile provision run --rm -T --no-deps migrate
# Running again must preserve the migration history and succeed.
dc --profile provision run --rm -T --no-deps migrate
control_password=$(sed -n 's/^CONTROL_PASSWORD=//p' "$envfile")
tenant_password=$(sed -n 's/^TENANT_PASSWORD=//p' "$envfile")
fixture_secret=$(sed -n 's/^PRIVATE_TOKEN_SECRET=//p' "$envfile")
dc --profile provision run --rm -T --no-deps -e PRODUCT_TEST_ONLY=1 -e "CONTROL_DATABASE_URL=postgresql://laundry_control:$control_password@$project-postgres:5432/$db" -e "TENANT_DATABASE_URL=postgresql://laundry_tenant:$tenant_password@$project-postgres:5432/$db" -e "PRIVATE_TOKEN_SECRET=$fixture_secret" migrate --test --test-concurrency=1 'tests/integration/*.test.mjs'
# Bootstrap only the disposable test stack; password stays on stdin.
fixture_password=$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')
if [[ $CI_RUN_E2E == true ]]; then printf '%s\n' "$fixture_password" > "$phase_root/admin-password"; fi
if [[ ${GITHUB_ACTIONS:-} == true ]]; then echo "::add-mask::$fixture_password"; fi
printf '%s\n' "$fixture_password" | dc --profile provision run --rm -T --no-deps migrate scripts/admin.mjs fixture-admin@example.invalid
dc up -d --no-build --wait --wait-timeout 240 frontend
curl --fail --silent --show-error "http://127.0.0.1:$port/api/health/live"
curl --fail --silent --show-error "http://127.0.0.1:$port/api/health/ready"
# Assert rendered pages, not only health endpoints.
curl --fail --silent --show-error --max-time 45 "http://127.0.0.1:$port/" | python3 -B ../../infra/http/assert-page.py footer
curl --fail --silent --show-error --max-time 45 "http://127.0.0.1:$port/login" | python3 -B ../../infra/http/assert-page.py login
}
phase_e2e() {
load_laundry
fixture_password=$(cat "$phase_root/admin-password")
if [[ ${GITHUB_ACTIONS:-} == true ]]; then echo "::add-mask::$fixture_password"; fi
if [[ ${MUMIX_WSL_CI:-} == 1 ]]; then npx playwright install chromium; else npx playwright install --with-deps chromium; fi
fixture_key=$(sed -n 's/^SMTP_OUTBOX_KEY=//p' "$phase_root/.env.smtp.laundry")
[[ $fixture_key =~ ^[a-f0-9]{64}$ ]]
PRODUCT_TEST_ONLY=1 PRODUCT_TEST_ORIGIN="http://127.0.0.1:$port" PRODUCT_TEST_ADMIN_PASSWORD="$fixture_password" \
  PRODUCT_TEST_SMTP_OUTBOX_KEY="$fixture_key" PRODUCT_TEST_PROJECT="$project" PRODUCT_TEST_DB="$db" npm run test:e2e
unset fixture_password
rm -f "$phase_root/admin-password"
}
phase_dependency() {
npm audit --audit-level=high
}
phase_source() {
bash ../../.github/scripts/scan-source.sh laundry
}
phase_image() {
load_laundry
image_list=$(dc --profile provision config --images | sort -u)
mapfile -t images <<<"$image_list"
[[ ${#images[@]} -eq 3 ]]
bash ../../.github/scripts/scan-images.sh "${images[@]}"
dc --profile provision down --volumes --remove-orphans
rm -f "$phase_root/owned"
# Only successful gates produce an attestation for the exact checkout.
python3 - "$revision" "$CI_RUN_E2E" <<'PY'
import hashlib,json,sys,os
from pathlib import Path
p=Path(".state/laundry");p.mkdir(parents=True,exist_ok=True)
assert not p.is_symlink() and not p.parent.is_symlink() and p.stat().st_mode & 0o077 == 0
data={"revision":sys.argv[1],"result":"pass","browser":"passed" if sys.argv[2]=="true" else "not_run","schema":{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(Path("db/migrations").glob("*.sql"))}}
tmp=p/"verification.tmp"
fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,"w") as f: json.dump(data,f)
os.replace(tmp,p/"verification.json")
PY
if [[ $CI_RUN_E2E == false ]]; then echo 'Routine CI passed; browser verification was not run.'; fi
echo 'Manual acceptance/security/restore gates are still required.'
}
phase_cleanup() {
if [[ -f $phase_root/owned ]]; then
  load_laundry || return 1
  dc --profile provision down --volumes --remove-orphans
fi
}
run_product_phases "$@"
