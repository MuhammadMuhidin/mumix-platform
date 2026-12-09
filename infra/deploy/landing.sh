#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/runtime.sh"
action=$1
image=landing-frontend:local
rollback_prefix=landing-frontend:rollback-

if [[ $action == config ]]; then
  docker compose --profile "*" config --format json | python3 ../../infra/deploy/no-published-ports.py
  exit
fi
if [[ $action == status ]]; then exec docker compose ps --all; fi
if [[ $action == logs ]]; then exec docker compose logs --no-color --tail=100; fi
if [[ $action == verify ]]; then verify_existing landing frontend; exit; fi
exec 9>>/run/lock/mumix-landing-deploy.lock
flock -n 9 || { echo 'Operasi Landing lain sedang berjalan.' >&2; exit 1; }
docker compose --profile "*" config --format json | python3 ../../infra/deploy/no-published-ports.py

retain_active() {
  local active id retained
  active=$(docker compose ps --all --quiet frontend)
  if [[ -z $active ]]; then return; fi
  active=$(existing_containers landing frontend)
  id=$(docker inspect --format '{{.Image}}' "$active")
  [[ $id =~ ^sha256:[a-f0-9]{64}$ ]] || { echo 'ID image Landing tidak valid.' >&2; return 1; }
  retained="$rollback_prefix${id#sha256:}"
  docker image tag "$id" "$retained"
  printf '[Landing] Image rollback tersimpan.\n'
}

case "$action" in
  resources)
    docker compose config --format json | python3 ../../infra/deploy/resources.py landing
    ;;
  build) docker compose build frontend ;;
  restart) restart_existing landing frontend ;;
  deploy|update)
    retain_active
    if ! docker network inspect proxy >/dev/null 2>&1; then
      docker network create proxy || docker network inspect proxy >/dev/null
    fi
    docker compose build frontend
    docker compose up -d --wait --no-build frontend
    page=$(docker compose exec -T frontend wget -qO- http://127.0.0.1:8080/)
    if [[ $page != *'class="mumix-unified-header"'* || $page != *'class="mumix-product-nav"'* ]]; then
        echo 'Landing aktif belum menyajikan header/navigasi kanonis.' >&2; exit 1
    fi
    ;;
  rollback)
    target=${ROLLBACK_IMAGE:-}
    expected="sha256:${target#"$rollback_prefix"}"
    if [[ $target != "$rollback_prefix"* || ! $expected =~ ^sha256:[a-f0-9]{64}$ ]] ||
       [[ $(docker image inspect --format '{{.Id}}' "$target") != "$expected" ]]; then
      echo 'ROLLBACK_IMAGE harus menunjuk tag Landing yang disimpan dengan ID image cocok.' >&2
      exit 1
    fi
    existing_containers landing frontend >/dev/null
    retain_active
    docker image tag "$expected" "$image"
    docker compose up -d --wait --no-build --pull never frontend
    ;;
esac

case "$action" in deploy|update|restart|rollback) verify_existing landing frontend ;; esac
