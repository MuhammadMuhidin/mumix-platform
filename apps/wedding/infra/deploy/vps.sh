#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."

mode=${1:?Pilih config, deploy, update atau update-pinned}
require_schema_match=${REQUIRE_SCHEMA_MATCH:-0}
case "$require_schema_match:$mode" in
  0:*|1:update|1:update-pinned) ;;
  *) echo 'REQUIRE_SCHEMA_MATCH=1 hanya untuk update stack existing.' >&2; exit 2 ;;
esac
exec 9>>/run/lock/wedding-deploy.lock
flock -n 9 || { echo 'Deployment lain sedang berjalan.' >&2; exit 1; }

# Only generate credentials when no Wedding state exists on this Docker daemon.
# Fail closed if Docker cannot be queried, including when the daemon is unavailable.
secret_mode=--validate-only
if [[ $mode == deploy || $mode == config ]]; then
  volumes=$(docker volume ls --format '{{.Name}}')
  containers=$(docker ps -aq --filter label=com.docker.compose.project=wedding)
  legacy_containers=$(docker ps -aq --filter label=com.docker.compose.project=mumix-wedding)
  if ! grep -Eq '^(wedding_|mumix-wedding_)' <<< "$volumes" &&
     [[ -z $containers && -z $legacy_containers ]]; then
    secret_mode=--generate-missing
  fi
fi
if [[ ! -f .env ]]; then
  if [[ $secret_mode != --generate-missing ]]; then
    echo 'Salin .env produksi existing; secret tidak boleh dibuat ulang.' >&2
    exit 1
  fi
  (umask 077; set -o noclobber; cat .env.example > .env)
fi

if [[ $mode == update || $mode == update-pinned ]]; then
  git diff --quiet && git diff --cached --quiet || { echo 'Commit or discard tracked local changes before updating.' >&2; exit 1; }
  if [[ $mode == update ]]; then
    [[ $(git branch --show-current) == main ]] || { echo 'Production update requires branch main.' >&2; exit 1; }
    git pull --ff-only
  fi
  mode=update
elif [[ $mode == config || $mode == deploy ]]; then
  python3 infra/deploy/prepare-secrets.py "$secret_mode"
  if [[ $mode == config ]]; then
    docker compose --profile "*" config --format json | python3 ../../infra/deploy/no-published-ports.py
    daemon_cpus=$(docker info --format '{{.NCPU}}')
    docker compose --profile provision config --format json | python3 infra/deploy/check-cpu-limits.py "$daemon_cpus"
    echo "Konfigurasi Wedding valid; periksa ADMIN_WA sebelum membuka layanan publik."
    exit 0
  fi
  source ../../infra/deploy/admin.sh
  read_admin_credentials 12 128
else
  exit 2
fi

# Recheck after a direct update's pull, before building or changing containers.
python3 -B ../../infra/deploy/operator_state.py wedding

# Updates never initialize or rotate credentials for existing state.
if [[ $mode == update ]]; then
  python3 infra/deploy/prepare-secrets.py --validate-only
fi
source infra/deploy/build-images.sh
prepare_build_tags
docker compose --profile "*" config --format json | python3 ../../infra/deploy/no-published-ports.py
project=$(docker compose config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["name"])')
if [[ $project != wedding ]]; then
  echo "Expected Compose project wedding; got $project. Check COMPOSE_PROJECT_NAME before deploying; no containers or volumes were changed." >&2
  exit 1
fi
docker compose config --format json | python3 infra/deploy/production-guard.py identity "$mode"
# Validate against the Docker daemon (not the client host) before building or changing containers.
daemon_cpus=$(docker info --format '{{.NCPU}}')
docker compose --profile provision config --format json | python3 infra/deploy/check-cpu-limits.py "$daemon_cpus"
if [[ ${SECURITY_GATE:-0} == 1 ]]; then
  make security
fi

check_existing_schema() {
  local running domain service
  docker volume inspect wedding_postgres_data wedding_redis_queue_data wedding_minio_data >/dev/null || return 1
  running=$(docker compose ps --status running --services) || return 1
  for service in postgres redis-queue minio; do
    if ! grep -Fxq "$service" <<< "$running"; then
      echo "Layanan existing Wedding belum berjalan: $service." >&2
      return 1
    fi
  done
  for domain in auth order invitation media; do
    bash infra/deploy/database-access.sh verify-exact "$domain" || return 1
  done
}

if [[ $require_schema_match == 1 ]]; then
  check_existing_schema
  docker network inspect proxy >/dev/null
elif ! docker network inspect proxy >/dev/null 2>&1; then
  docker network create proxy || docker network inspect proxy >/dev/null
fi

# Fresh-deploy-only topology: never silently replace a legacy database.
for domain in auth order invitation media; do
  if [[ -n $(docker volume ls -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.volume=$domain-db-data") ]]; then
    echo 'Legacy database volume detected; use a clean deployment or a verified manual migration. No data was deleted.' >&2
    exit 1
  fi
done
skip_migrations=$require_schema_match
if [[ $mode == update && $skip_migrations == 0 ]] && check_existing_schema >/dev/null 2>&1; then
  skip_migrations=1
fi
build_release_images "$skip_migrations"

# Recheck after the build, before touching running services.
docker compose config --format json | python3 infra/deploy/production-guard.py identity "$mode"
if [[ $skip_migrations == 1 ]]; then check_existing_schema; fi
snapshot_dir=
legacy=()
for old_service in core backend media redis-app; do
  ids=$(docker ps -aq --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$old_service")
  if [[ -n $ids ]]; then
    if [[ $old_service == redis-app || $old_service == core ]]; then
      docker volume inspect "${project}_redis_app_data" >/dev/null
    fi
    while IFS= read -r id; do legacy+=("$id"); done <<< "$ids"
  fi
done
if (( ${#legacy[@]} )) && [[ $mode != update ]]; then
  echo 'Existing Wedding runtime detected. Use update for the session cutover.' >&2
  exit 1
fi
migration_history_fingerprint() {
  local service applied
  for service in auth order invitation media; do
    applied=$(bash infra/deploy/database-access.sh history "$service") || return 1
    [[ -n $applied ]] || return 1
    printf '%s\n%s\n' "$service" "$applied"
  done
}

finish_pre_migration() {
  local rc=$? actual_history
  if (( rc == 0 )); then
    rm -r -- "$snapshot_dir"
  else
    if [[ -v writers_stopped && ! -v migration_started ]] && (( ${#running_writers[@]} )); then
      if actual_history=$(migration_history_fingerprint) && [[ $actual_history == "$before_history" ]] \
        && python3 -B ../../infra/deploy/migration_rollout.py "${running_writers[@]}"; then
        echo 'Container Wedding lama kembali sehat; percobaan ini belum menjalankan migrasi.' >&2
      else
        echo 'Container Wedding lama belum dapat dipulihkan secara aman.' >&2
      fi
    fi
    echo "Update berhenti; periksa snapshot privat di $snapshot_dir sebelum retry." >&2
  fi
}

if [[ $mode == update && ( $skip_migrations == 0 || ${#legacy[@]} -gt 0 ) ]]; then
  running_writers=()
  for service in redis-app core backend media worker frontend; do
    ids=$(docker ps --quiet --no-trunc --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$service")
    if [[ -n $ids ]]; then
      while IFS= read -r id; do running_writers+=("$id"); done <<< "$ids"
    fi
  done
  if (( ${#running_writers[@]} )); then
    before_history=$(migration_history_fingerprint)
  fi
  if [[ $skip_migrations == 0 ]]; then
    databases=()
    for service in auth order invitation media; do
      databases+=("$(docker compose config --format json | python3 infra/deploy/database-config.py "$service" NAME)")
    done
    context=$(git rev-parse HEAD | sha256sum)
    if (( ${#running_writers[@]} )); then
      python3 -B ../../infra/deploy/migration-backup.py preflight wedding "${context%% *}" "${databases[@]}"
    fi
  fi

  snapshot_dir=$(mktemp -d)
  trap finish_pre_migration EXIT
  mkdir "$snapshot_dir/before" "$snapshot_dir/after"
  writers_stopped=1
  docker compose stop frontend worker
  if (( ${#legacy[@]} )); then
    docker stop "${legacy[@]}"
    # Drain both 60-second sliding rate windows before accepting traffic again.
    cutover_time=$SECONDS
  fi
  if [[ $require_schema_match == 0 ]]; then docker compose up -d --wait --no-build postgres; fi
  for service in auth order invitation media; do
    bash infra/deploy/database-access.sh snapshot "$service" > "$snapshot_dir/before/$service.json"
  done
  python3 infra/deploy/production-guard.py baseline "$snapshot_dir/before"
  if [[ $skip_migrations == 0 ]]; then
    backup_id=$(python3 -B ../../infra/deploy/migration-backup.py create wedding "${context%% *}" "${databases[@]}")
    echo "Backup migrasi Wedding: $backup_id"
  else
    check_existing_schema
  fi
fi

# Recovery can only reopen writers before provisioning or migration begins.
migration_started=1

if [[ $skip_migrations == 0 ]]; then
  docker compose up -d --wait --no-build postgres redis-queue minio
  for service in auth order invitation media; do
    bash infra/deploy/database-access.sh init "$service"
  done
  for service in auth order invitation media; do
    database_url=$(bash infra/deploy/database-access.sh migration-url "$service")
    for attempt in 1 2 3; do
      echo "Migrasi dan verifikasi $service-service (percobaan $attempt/3)..."
      if DATABASE_URL="$database_url" docker run --rm --network wedding_database \
        -e DATABASE_URL "$(migration_image "$service")" \
        && bash infra/deploy/database-access.sh verify "$service"; then
        break
      fi
      if [[ $attempt == 3 ]]; then
        echo "Migrasi $service-service gagal setelah 3 percobaan." >&2
        exit 1
      fi
      echo "Migrasi $service-service gagal. Mengulang percobaan $((attempt + 1))/3..." >&2
      sleep 3
    done
  done
fi

if [[ -n $snapshot_dir ]]; then
  for service in auth order invitation media; do
    bash infra/deploy/database-access.sh snapshot "$service" > "$snapshot_dir/after/$service.json"
  done
  python3 infra/deploy/production-guard.py compare "$snapshot_dir/before" "$snapshot_dir/after"
fi

for service in auth order invitation media; do
  bash infra/deploy/database-access.sh provision "$service"
done
docker compose --profile provision run --rm --no-deps --pull never --name "$project-storage-init" -T storage-init

if [[ $mode == deploy ]]; then
  docker compose run --rm --no-deps -T -e ADMIN_EMAIL -e ADMIN_PASSWORD \
    frontend node /app/auth/dist/create-admin.js
  unset ADMIN_PASSWORD
fi

if [[ $mode == update ]]; then
  bash infra/deploy/import-sessions.sh
fi
if [[ -v cutover_time ]] && (( SECONDS < cutover_time + 60 )); then
  sleep "$((cutover_time + 60 - SECONDS))"
fi
dependencies=()
if [[ $require_schema_match == 1 ]]; then dependencies=(--no-deps); fi
MUMIX_SMTP_DIRECTORY="${MUMIX_SMTP_PRODUCTION_DIRECTORY:-}" docker compose up -d --wait --no-build "${dependencies[@]}" worker frontend
docker compose exec -T frontend node -e 'fetch("http://127.0.0.1:4003/themes/catalog",{signal:AbortSignal.timeout(5000)}).then(async r=>{if(!r.ok||!(await r.json()).success)process.exitCode=1}).catch(()=>{process.exitCode=1})'
source ../../infra/deploy/runtime.sh
verify_existing wedding postgres redis-queue minio worker frontend
if (( ${#legacy[@]} )); then docker rm "${legacy[@]}"; fi
