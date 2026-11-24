#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

mode=${1:?Pilih deploy atau update}
exec 9>"$(git rev-parse --git-path wedding-vps.lock)"
flock -n 9 || { echo 'Deployment lain sedang berjalan.' >&2; exit 1; }

if [[ ! -f .env ]]; then
  (umask 077; set -o noclobber; cat .env.example > .env)
  echo 'Isi konfigurasi produksi di .env, lalu jalankan make deploy.' >&2
  exit 1
fi

if [[ $mode == update ]]; then
  git diff --quiet && git diff --cached --quiet || { echo 'Commit or discard tracked local changes before updating.' >&2; exit 1; }
  [[ $(git branch --show-current) == main ]] || { echo 'Production update requires branch main.' >&2; exit 1; }
  git pull --ff-only
elif [[ $mode == deploy ]]; then
  if [[ -z ${ADMIN_EMAIL:-} ]]; then
    read -r -p 'Email Admin: ' ADMIN_EMAIL
  fi
  if [[ -z ${ADMIN_PASSWORD:-} ]]; then
    read -rs -p 'Kata sandi Admin (minimal 12 karakter): ' ADMIN_PASSWORD
    printf '\n'
  fi
  if [[ -z $ADMIN_EMAIL || ${#ADMIN_PASSWORD} -lt 12 || ${#ADMIN_PASSWORD} -gt 128 ]]; then
    echo 'Email Admin dan kata sandi 12–128 karakter diperlukan.' >&2
    exit 1
  fi
  export ADMIN_EMAIL ADMIN_PASSWORD
else
  exit 2
fi

# Generate only newly introduced credentials; never silently rotate existing credentials.
python3 infra/deploy/prepare-secrets.py
docker compose config --quiet
if [[ ${SECURITY_GATE:-0} == 1 ]]; then
  make security
fi
if ! docker network inspect proxy >/dev/null 2>&1; then
  docker network create proxy
fi

docker compose build --parallel
docker compose --profile provision build minio-init
for service in auth order invitation media; do
  docker build -f infra/deploy/migrate.Dockerfile -t "wedding-migrate-$service" "services/$service-service"
done

docker compose up -d --wait --no-build auth-db order-db invitation-db media-db auth-redis invitation-redis redis minio
for service in auth order invitation media; do
  database_url=$(bash infra/deploy/database-access.sh migration-url "$service")
  for attempt in 1 2 3; do
    if DATABASE_URL="$database_url" docker run --rm --network "wedding-$service-data" \
      -e DATABASE_URL "wedding-migrate-$service"; then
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

for service in auth order invitation media; do
  bash infra/deploy/database-access.sh provision "$service"
done
docker compose --profile provision run --rm --no-deps --pull never -T minio-init

if [[ $mode == deploy ]]; then
  docker compose run --rm --no-deps -T -e ADMIN_EMAIL -e ADMIN_PASSWORD \
    auth-service node dist/create-admin.js
  unset ADMIN_PASSWORD
fi

docker compose up -d --wait --no-build
