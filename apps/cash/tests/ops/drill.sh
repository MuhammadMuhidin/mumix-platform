#!/usr/bin/env bash
# Linux, Docker Compose v2, GnuPG, OpenSSH, rclone. Only fresh synthetic projects.
set -euo pipefail
umask 077
scratch=$(mktemp -d)
export CASH_STATE_ROOT="$scratch/state" GNUPGHOME="$scratch/gnupg"
export CASH_PROJECT="cash-drill-$(date +%s)-$$"
restored="cash-restore-${CASH_PROJECT#cash-drill-}"
base=$(git rev-parse HEAD)
export APP_IMAGE="mumix-cash-runtime:$base" OPERATOR_IMAGE="mumix-cash-operator:$base"
mkdir -m700 "$GNUPGHOME" "$scratch/staging" "$scratch/offhost"
ssh-keygen -q -t ed25519 -N '' -f "$scratch/client"
ssh-keygen -q -t ed25519 -N '' -f "$scratch/host"
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key "Fixture <backup@example.invalid>" rsa2048 encr 1d
fingerprint=$(gpg --list-keys --with-colons | awk -F: '$1=="fpr" {print $10; exit}')
free_port() { python3 -c 'import socket; s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }
sftp_port=$(free_port)
echo "[127.0.0.1]:$sftp_port $(cat "$scratch/host.pub")" > "$scratch/known_hosts"
cat > "$scratch/ssh_config" <<EOF
Host drill-backup
    HostName 127.0.0.1
    Port $sftp_port
    IdentityFile $scratch/client
    IdentitiesOnly yes
    UserKnownHostsFile $scratch/known_hosts
    StrictHostKeyChecking yes
EOF
rclone serve sftp "$scratch/offhost" --addr "127.0.0.1:$sftp_port" --user drill \
  --key "$scratch/host" --authorized-keys "$scratch/client.pub" >"$scratch/sftp.log" 2>&1 &
sftp_pid=$!
trap 'kill "$sftp_pid" 2>/dev/null || true; echo "State drill: $scratch"' EXIT
configure() {
  local project=$1 port=$2
  python3 infra/configure.py "$project"
  python3 - "$CASH_STATE_ROOT/$project/stack.env" "$port" "$scratch" "$fingerprint" <<'PY'
from pathlib import Path
import sys
path,port,scratch,fingerprint=sys.argv[1:]
p=Path(path)
settings=dict(line.split("=",1) for line in p.read_text().splitlines())
settings.update(APP_PORT=port, APP_ORIGIN="http://localhost:"+port,
                BACKUP_MODE="offsite", STAGING_DIR=scratch+"/staging", BACKUP_REMOTE="drill@drill-backup:/",
                BACKUP_SSH_CONFIG=scratch+"/ssh_config", BACKUP_RECIPIENT=fingerprint)
# These keys also satisfy the fallback expressions when Compose reads stack.env directly.
for name in ("FRONTEND","POSTGRES","MINIO"):
    for suffix in ("CPUS","MEMORY"):
        settings.pop(name+"_"+suffix, None)
for name,mem in (("APP","512m"),("DB","256m"),("STORAGE","512m"),("SCANNER","2g")):
    settings.update({name+"_CPUS":"1",name+"_MEMORY":mem})
p.write_text("".join(k+"="+v+"\n" for k,v in settings.items()))
PY
}
port=$(free_port)
configure "$CASH_PROJECT" "$port"
configure "$restored" "$(free_port)"
dc() { COMPOSE_PROJECT_NAME="$CASH_PROJECT" docker compose -p "$CASH_PROJECT" --env-file "$CASH_STATE_ROOT/$CASH_PROJECT/stack.env" -f docker-compose.yml -f docker-compose.runtime.yml "$@"; }
db() { dc exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U postgres -d cash "$@"; }
verify_amount() { [[ $(db -c 'SELECT sum(amount) FROM ledger_entries') == 9007199254740993 ]]; }
health() { curl -fsS --retry 20 --retry-all-errors --retry-delay 1 "http://127.0.0.1:$port/api/health/$1"; }
# Simulate a private operator checkout on the first initialization.
(
  original_mode=$(stat -c %a infra/init-db.sh)
  trap 'chmod "$original_mode" infra/init-db.sh' EXIT
  chmod 0700 infra/init-db.sh
  make deploy
)
make status
# Resolve the actual Compose models, verifying the shared ingress is frontend-only.
dc config --format json | python3 -c 'import json,sys; c=json.load(sys.stdin); assert "proxy" not in c["networks"]; assert all("proxy" not in s.get("networks", {}) for s in c["services"].values())'
COMPOSE_PROJECT_NAME=cash docker compose -p cash --env-file "$CASH_STATE_ROOT/$CASH_PROJECT/stack.env" -f docker-compose.yml -f docker-compose.runtime.yml -f docker-compose.prod.yml --profile operator config --format json | python3 -c 'import json,sys; c=json.load(sys.stdin); assert c["networks"]["proxy"]["external"] and c["networks"]["proxy"]["name"]=="proxy"; assert {n for n,s in c["services"].items() if "proxy" in s.get("networks", {})}=={"frontend"}'
for service in postgres minio scanner frontend; do
  [[ $(docker inspect -f '{{.Name}}' "$(dc ps -q "$service")") == "/$CASH_PROJECT-$service" ]]
done
health live
health ready
# A healthy MinIO server with an invalid app permission must not pass readiness.
dc run --rm -T --no-deps --entrypoint sh storage-init -ec '
  export NO_PROXY=minio no_proxy=minio
  mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
  mc admin policy detach local cash-quarantine --user "$STORAGE_ACCESS_KEY" >/dev/null
'
[[ $(curl -sS -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/api/health/ready") == 503 ]]
dc run --rm -T storage-init
health ready
app=$(dc ps -q frontend)
make update
make update
[[ $(dc ps -q frontend) == "$app" ]]
for service in minio postgres; do
  [[ $(docker inspect -f '{{len .HostConfig.PortBindings}}' "$(dc ps -q "$service")") == 0 ]]
done
[[ $(db -c 'SHOW log_error_verbosity') == terse ]]
[[ $(db -c 'SHOW log_min_error_statement') == panic ]]
[[ $(db -c 'SHOW log_parameter_max_length_on_error') == 0 ]]
# Exercise a schema mismatch on the empty disposable cluster, keeping fixture data out of it.
db -c 'ALTER TABLE invoices RENAME COLUMN voided_at TO drill_voided_at'
[[ $(curl -sS -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/api/health/ready") == 503 ]]
db -c 'ALTER TABLE invoices RENAME COLUMN drill_voided_at TO voided_at'
health ready
db < tests/ops/seed.sql
dc run --rm -T --no-deps --entrypoint sh storage-init -ec '
  export NO_PROXY=minio no_proxy=minio
  mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
  printf %s synthetic-object | mc pipe "local/$STORAGE_BUCKET/drill/quarantine/sample"
'
dc stop minio
[[ $(curl -sS -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/api/health/ready") == 503 ]]
health live
dc start minio
dc restart postgres frontend
health ready
verify_amount
# A concurrent operator must fail without changing any service.
if flock "$CASH_STATE_ROOT/$CASH_PROJECT/ops.lock" make update; then exit 1; fi
make backup
archive=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["archive"])' "$CASH_STATE_ROOT/$CASH_PROJECT/last-backup.json")
# Exercise recovery with all source services offline, retaining the original volumes.
dc rm --stop --force
CASH_PROJECT="$restored" ARCHIVE="$archive" make restore
CASH_PROJECT="$restored" verify_amount
if CASH_PROJECT="$restored" ARCHIVE="$archive" make restore; then exit 1; fi
CASH_PROJECT="$restored" dc rm --stop --force
make update
verify_amount
# Exercise local backup and isolated restore without using GPG/SFTP.
local_restored="$restored-local"
configure "$local_restored" "$(free_port)"
python3 - "$CASH_STATE_ROOT/$CASH_PROJECT/stack.env" "$CASH_STATE_ROOT/$local_restored/stack.env" "$CASH_STATE_ROOT/$CASH_PROJECT/backups" <<'PY'
from pathlib import Path
import sys
for name in sys.argv[1:3]:
    p = Path(name)
    settings = dict(line.split("=", 1) for line in p.read_text().splitlines())
    settings.update(BACKUP_MODE="local", BACKUP_RECIPIENT="", BACKUP_REMOTE="",
                    BACKUP_SSH_CONFIG="", STAGING_DIR="", BACKUP_LOCAL_DIR=sys.argv[3])
    p.write_text("".join(k+"="+v+"\n" for k,v in settings.items()))
PY
make backup
local_archive=$(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); assert r["mode"]=="local"; print(r["archive"])' "$CASH_STATE_ROOT/$CASH_PROJECT/last-backup.json")
[[ "$local_archive" == *.tar ]]
CASH_PROJECT="$local_restored" ARCHIVE="$local_archive" make restore
CASH_PROJECT="$local_restored" verify_amount
CASH_PROJECT="$local_restored" dc rm --stop --force
# Two version-labelled releases exercise application-only rollback and an additive upgrade.
# Keep artificial revisions/migrations outside the PR and the source checkout.
checkout=$(git rev-parse --show-toplevel)
product_path=$(git rev-parse --show-prefix)
git clone --quiet --local --no-checkout "$checkout" "$scratch/release"
git -C "$scratch/release" checkout --quiet --detach "$base"
(
  cd "$scratch/release/$product_path"
  git config user.email fixture@example.invalid
  git config user.name Fixture
  fixture_release() {
    local rev
    rev=$(git rev-parse HEAD)
    for target in runtime operator; do
      { echo "FROM mumix-cash-$target:$base"; echo "LABEL org.opencontainers.image.revision=$rev"
        if [[ $target == operator && -f prisma/migrations/209901010001_drill/migration.sql ]]; then
          echo 'COPY prisma/migrations /app/prisma/migrations'
          echo 'COPY infra/migrations.sha256 /app/infra/migrations.sha256'
        fi
      } | docker build --file - --tag "mumix-cash-$target:$rev" .
    done
  }
  chmod -R a+rX prisma infra
  git commit --quiet --allow-empty -m 'Synthetic compatible release'
  fixture_release
  make update
  make rollback
  [[ $(docker inspect -f '{{.Image}}' "$(dc ps -q frontend)") == "$(docker image inspect -f '{{.Id}}' "$APP_IMAGE")" ]]
  mkdir -p prisma/migrations/209901010001_drill
  echo 'CREATE TABLE ops_drill (id integer PRIMARY KEY);' > prisma/migrations/209901010001_drill/migration.sql
  sha256sum prisma/migrations/*/migration.sql > infra/migrations.sha256
  chmod -R a+rX prisma infra
  git add prisma/migrations infra/migrations.sha256
  git commit --quiet -m 'Synthetic additive migration'
  fixture_release
  make update
  [[ $(db -c "SELECT to_regclass('public.ops_drill')") == ops_drill ]]
  if make rollback; then exit 1; fi
  verify_amount
)
dc stop
echo 'Drill selesai: clean deploy, update ulang, restart, lock, backup, restore, rekonsiliasi, rollback dan upgrade.'
