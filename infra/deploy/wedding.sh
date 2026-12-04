#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/runtime.sh"
action=$1
if [[ $action == config ]]; then exec docker compose --profile provision config --quiet; fi
if [[ $action == status ]]; then exec docker compose ps --all; fi
if [[ $action == logs ]]; then exec docker compose logs --no-color --tail=100; fi
if [[ $action == verify ]]; then
  verify_existing wedding postgres redis-app redis-queue minio core backend worker frontend
  exit
fi
exec 9>>/run/lock/wedding-deploy.lock
flock -n 9 || { echo 'Operasi Wedding lain sedang berjalan.' >&2; exit 1; }
source infra/deploy/build-images.sh
case "$action" in
  sso-stage|sso-check|sso-bind)
    [[ ${IDENTITY_TEST_ONLY:-} == disposable ]] || exit 2
    python3 infra/deploy/prepare-secrets.py --validate-only
    verify_existing wedding postgres redis-app redis-queue minio core backend worker frontend
    prepare_build_tags
    for service in core frontend; do
      if [[ $service == core ]]; then tag=$WEDDING_AUTH_IMAGE_TAG; else tag=$WEDDING_FRONTEND_IMAGE_TAG; fi
      [[ $(docker inspect --format '{{.Image}}' "wedding-$service") == "$(docker image inspect --format '{{.Id}}' "wedding-$service:$tag")" ]] || { echo 'Image staging Wedding berbeda dari checkout.' >&2; exit 1; }
    done
    bash infra/deploy/database-access.sh verify-exact auth
    if [[ $action == sso-stage ]]; then
      docker compose up -d --no-deps --no-build --pull never --wait core frontend
      verify_existing wedding postgres redis-app redis-queue minio core backend worker frontend
    else
      [[ ${IDENTITY_STAGE_ACCOUNT:-} =~ ^identity-test-[a-z0-9._-]{1,100}@example\.invalid$ ]] || exit 2
      if [[ $action == sso-bind ]]; then
        [[ $(docker exec wedding-core printenv ADMIN_SSO_ENABLED) == 1 ]] || exit 2
      fi
      subject=$(cat)
      [[ $subject =~ ^[0-9a-fA-F-]{36}$ ]] || exit 2
      args=()
      [[ $action != sso-check ]] || args+=(--check)
      # Owner connection is restricted to the ephemeral operator, never the live core.
      database_url=$(bash infra/deploy/database-access.sh migration-url auth)
      printf '%s' "$subject" | DATABASE_URL="$database_url" docker compose run --rm --no-deps --pull never -T -e DATABASE_URL core node dist/bind-admin-sso.js "$IDENTITY_STAGE_ACCOUNT" "${args[@]}"
    fi
    ;;
  resources)
    python3 infra/deploy/prepare-secrets.py --validate-only
    docker compose config --format json | python3 ../../infra/deploy/resources.py wedding
    ;;
  admin|reset-password)
    python3 infra/deploy/prepare-secrets.py --validate-only
    verify_existing wedding postgres redis-app redis-queue minio core backend worker frontend
    source ../../infra/deploy/admin.sh
    prepare_build_tags
    core_id=$(existing_containers wedding core)
    expected=$(docker inspect --format '{{.Image}}' "$core_id")
    actual=$(docker image inspect --format '{{.Id}}' "wedding-core:$WEDDING_AUTH_IMAGE_TAG")
    [[ $actual == "$expected" ]] || { echo 'Checkout tidak cocok dengan core aktif.' >&2; exit 1; }
    bash infra/deploy/database-access.sh verify-exact auth
    if [[ $action == reset-password ]]; then
      read_reset_credentials 12 128
      printf '%s' "$ADMIN_PASSWORD" | docker compose run --rm --no-deps --pull never -T core node dist/create-admin.js reset "$ADMIN_EMAIL"
    else
      read_admin_credentials 12 128
      docker compose run --rm --no-deps --pull never -T -e ADMIN_EMAIL -e ADMIN_PASSWORD core node dist/create-admin.js
    fi
    unset ADMIN_PASSWORD
    ;;
  build)
    prepare_build_tags
    build_release_images
    ;;
  restart|rollback)
    docker compose config --format json | python3 infra/deploy/production-guard.py identity update
    if [[ $action == restart ]]; then
      restart_existing wedding core backend worker frontend
      verify_existing wedding postgres redis-app redis-queue minio core backend worker frontend
      exit
    fi
    target=${ROLLBACK_REVISION:-}
    if [[ ! $target =~ ^[a-f0-9]{40}$ ]] || ! git merge-base --is-ancestor "$target" HEAD; then
      echo 'ROLLBACK_REVISION harus SHA penuh dari rilis Wedding sebelumnya.' >&2
      exit 2
    fi
    if ! git diff --quiet HEAD -- . || ! git diff --quiet "$target" HEAD -- docker-compose.yml .env.example infra/minio infra/redis \
       services/{auth,order,invitation,media}-service/prisma; then
      echo 'Checkout, Compose, penyimpanan atau skema berbeda. Ikuti runbook rollback Wedding.' >&2
      exit 1
    fi
    prepare_build_tags "$target"
    for domain in auth order invitation media; do
      bash infra/deploy/database-access.sh verify-exact "$domain"
    done
    for image in "wedding-core:$WEDDING_AUTH_IMAGE_TAG" "wedding-backend:$WEDDING_BACKEND_IMAGE_TAG" "wedding-frontend:$WEDDING_FRONTEND_IMAGE_TAG"; do
      docker image inspect "$image" >/dev/null
    done
    docker compose stop frontend
    docker compose up -d --no-deps --no-build --pull never --wait core backend worker
    docker compose exec -T backend node -e 'fetch("http://127.0.0.1:4003/themes/catalog", {signal: AbortSignal.timeout(5000)}).then(async r => {if (!r.ok || !(await r.json()).success) throw Error("Catalog smoke test failed")}).catch(() => {console.error("Catalog smoke test failed; inspect core/backend logs."); process.exitCode=1})'
    docker compose up -d --no-deps --no-build --pull never --wait frontend
    verify_existing wedding postgres redis-app redis-queue minio core backend worker frontend
    ;;
esac
