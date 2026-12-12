#!/usr/bin/env bash
set -euo pipefail
product=${1:-}
action=${2:-}
case "$product" in
  landing) project=landing ;;
  wedding) project=wedding ;;
  cash) project=cash ;;
  order) project=order ;;
  booking) project=booking ;;
  *) echo 'Pilih PRODUCT=landing, PRODUCT=wedding, PRODUCT=cash, PRODUCT=order, atau PRODUCT=booking.' >&2; exit 2 ;;
esac
case "$action" in config|status|verify|build|deploy|update|resources|restart|rollback|admin|reset-password|logs|images) ;; *) exit 2 ;; esac
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"

# The same input boundary applies to dirty-check and revision-skip decisions.
shared_inputs=(packages design-system infra Makefile)
if [[ $action == update ]] && ! git diff --quiet HEAD -- "apps/$product" "${shared_inputs[@]}"; then
  echo 'Update membutuhkan checkout rilis produk yang bersih.' >&2
  exit 1
fi
if [[ $action == update && -n ${DEPLOYED_REVISION:-} ]]; then
  if [[ ! $DEPLOYED_REVISION =~ ^[a-f0-9]{40}$ ]] ||
     ! git cat-file -e "$DEPLOYED_REVISION^{commit}" 2>/dev/null ||
     ! deployed_tree=$(git rev-parse --verify "$DEPLOYED_REVISION:apps/$product" 2>/dev/null); then
    echo 'DEPLOYED_REVISION harus menunjuk tree produk yang tercatat pada rilis aktif.' >&2
    exit 2
  fi
  current_tree=$(git rev-parse --verify "HEAD:apps/$product")
  # Shared implementation changes must not be skipped by a product-only tree comparison.
  if [[ $deployed_tree == "$current_tree" ]] && git diff --quiet "$DEPLOYED_REVISION" HEAD -- "${shared_inputs[@]}"; then
    printf '%s\n' "Tree $product sama dengan rilis aktif. Tidak ada operasi Docker."
    exit 0
  fi
fi

# Shared scanner is deployed independently; never start/replace it from a product rollout.
if [[ $action == deploy || $action == update ]]; then
  if [[ $product != landing && ( $product != cash || ${CASH_PROJECT:-cash} == cash ) ]]; then
    bash "$root/infra/scanner/manage.sh" verify >/dev/null || {
      echo 'Shared scanner belum siap. Jalankan make scanner-deploy dan make scanner-verify dahulu.' >&2
      exit 1
    }
  fi
fi

# Only canonical production projects load the shared SMTP credential.
unset MUMIX_SMTP_DIRECTORY MUMIX_SMTP_PRODUCTION_DIRECTORY
if [[ $product != landing && ( $product != cash || ${CASH_PROJECT:-cash} == cash ) ]]; then
  if [[ $action == deploy || $action == update ]]; then
    python3 "$root/infra/deploy/smtp-config.py" validate || {
      echo 'Siapkan konfigurasi SMTP melalui make smtp-config sebelum rollout.' >&2
      exit 1
    }
  fi
  export MUMIX_SMTP_PRODUCTION_DIRECTORY="$root"
fi

cd "$root/apps/$product"
if [[ $product == order || $product == booking ]]; then exec python3 infra/ops.py "$action"; fi
if [[ $product != cash ]]; then
  if [[ $action == resources ]]; then
    for key in FRONTEND_CPUS FRONTEND_MEMORY CORE_CPUS CORE_MEMORY BACKEND_CPUS BACKEND_MEMORY WORKER_CPUS WORKER_MEMORY POSTGRES_CPUS POSTGRES_MEMORY REDIS_APP_CPUS REDIS_APP_MEMORY REDIS_QUEUE_CPUS REDIS_QUEUE_MEMORY MINIO_CPUS MINIO_MEMORY WEDDING_NODE_CPUS WEDDING_BACKEND_CPUS WEDDING_WORKER_CPUS; do
      if [[ -v "$key" ]]; then
        echo "Hapus override shell $key; gunakan .env produk." >&2
        exit 2
      fi
    done
  fi
  if [[ ${COMPOSE_PROJECT_NAME:-$project} != "$project" ||
        ${COMPOSE_FILE:-docker-compose.yml} != docker-compose.yml ||
        -n ${COMPOSE_ENV_FILES:-}${COMPOSE_PROFILES:-}${COMPOSE_DISABLE_ENV_FILE:-} ]]; then
    echo 'Override Compose tidak cocok dengan konfigurasi kanonis produk.' >&2
    exit 2
  fi
  export COMPOSE_PROJECT_NAME="$project" COMPOSE_FILE=docker-compose.yml COMPOSE_REMOVE_ORPHANS=false
fi

if [[ ( $action == admin || $action == reset-password ) && $product == landing ]]; then
  echo 'Landing tidak memiliki akun admin.' >&2
  exit 2
fi
if [[ $action == images ]]; then
  case "$product" in
    landing) filters=(landing-frontend) ;;
    wedding) filters=(wedding-frontend wedding-core wedding-backend wedding-postgres wedding-redis wedding-minio 'wedding-migrate-*') ;;
    cash) filters=(cash-frontend cash-operator cash-postgres cash-minio) ;;
  esac
  for image in "${filters[@]}"; do
    docker image ls --filter "reference=$image" --format '{{.Repository}}:{{.Tag}} {{.ID}}'
  done
  exit 0
fi
if [[ $action == verify ]]; then
  case ${VERIFY_PUBLIC:-0} in 0|1) ;; *) echo 'Gunakan VERIFY_PUBLIC=0 atau VERIFY_PUBLIC=1.' >&2; exit 2 ;; esac
  if [[ $product == cash && ${VERIFY_PUBLIC:-0} == 1 && ${CASH_PROJECT:-cash} != cash ]]; then
    echo 'Verifikasi domain publik hanya untuk project cash.' >&2
    exit 2
  fi
  case "$product" in
    landing)
      bash "$root/infra/deploy/landing.sh" verify
      origin=https://www.mumix.biz.id health_path=/healthz
      ;;
    wedding)
      bash "$root/infra/deploy/wedding.sh" verify
      origin=https://wedding.mumix.biz.id health_path=/health
      ;;
    cash)
      python3 infra/ops.py verify
      origin=https://cash.mumix.biz.id health_path=/api/health/ready
      ;;
  esac
  if [[ ${VERIFY_PUBLIC:-0} == 1 ]]; then
    for path in "$health_path" /; do
      status=$(curl --disable --proto '=https' --silent --show-error --max-time 15 \
        --header 'Cache-Control: no-cache' --output /dev/null --write-out '%{http_code}' "$origin$path")
      if [[ $status != 200 ]]; then
        echo "$origin$path mengembalikan HTTP $status, diharapkan 200." >&2
        exit 1
      fi
      printf '%s HTTP 200\n' "$origin$path"
    done
  fi
  exit 0
fi

case "$product:$action" in
  landing:*) exec bash "$root/infra/deploy/landing.sh" "$action" ;;
  wedding:config|wedding:deploy) exec bash infra/deploy/vps.sh "$action" ;;
  wedding:update) exec bash infra/deploy/vps.sh update-pinned ;;
  wedding:*) exec bash "$root/infra/deploy/wedding.sh" "$action" ;;
  cash:build) exec bash infra/build.sh ;;
  cash:*) exec python3 infra/ops.py "$action" ;;
esac
