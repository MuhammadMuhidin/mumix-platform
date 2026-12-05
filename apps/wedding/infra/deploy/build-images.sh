#!/usr/bin/env bash
# Sourced by vps.sh; immutable source-tree tags prevent stale images after failed updates.
# CI uses the default :local tags and continues to build the full stack.
prepare_build_tags() {
  local context key prefix value revision=${1:-HEAD}
  prefix=$(git rev-parse --show-prefix) || return 1
  revision=$(git rev-parse --verify "$revision^{commit}") || return 1
  if [[ -n $(git status --porcelain --untracked-files=normal -- services infra/minio infra/redis infra/deploy/migrate.Dockerfile) ]]; then
    echo 'Commit or remove untracked/modified build-context files before deploying.' >&2
    return 1
  fi
  for key in FRONTEND AUTH BACKEND MINIO REDIS; do
    case "$key" in
      FRONTEND) context=services/web-frontend ;;
      AUTH) context=services/auth-service ;;
      REDIS) context=infra/redis/Dockerfile ;;
      BACKEND)
        value=$(set -o pipefail; git rev-parse "$revision:${prefix}services/backend" "$revision:${prefix}services/order-service" "$revision:${prefix}services/invitation-service" "$revision:${prefix}services/media-service" | git hash-object --stdin) || return 1
        export WEDDING_BACKEND_IMAGE_TAG="$value"
        continue ;;
      MINIO)
        context=infra/minio/Dockerfile
        value=$(set -o pipefail; git rev-parse "$revision:${prefix}infra/minio/Dockerfile.mc" "$revision:${prefix}infra/minio/runtime-policy.json" "$revision:${prefix}infra/minio/provision.sh" | git hash-object --stdin) || return 1
        export WEDDING_MINIO_INIT_IMAGE_TAG="$value"
        ;;
    esac
    value=$(git rev-parse --verify "$revision:${prefix}$context") || return 1
    export "WEDDING_${key}_IMAGE_TAG=$value"
  done
}

migration_image() {
  local service=$1 fingerprint prefix
  prefix=$(git rev-parse --show-prefix) || return 1
  fingerprint=$(git rev-parse "HEAD:${prefix}infra/deploy/migrate.Dockerfile" \
    "HEAD:${prefix}services/$service-service/package.json" \
    "HEAD:${prefix}services/$service-service/pnpm-lock.yaml" \
    "HEAD:${prefix}services/$service-service/pnpm-workspace.yaml" \
    "HEAD:${prefix}services/$service-service/prisma.config.ts" \
    "HEAD:${prefix}services/$service-service/prisma" | git hash-object --stdin)
  printf 'wedding-migrate-%s:%s\n' "$service" "$fingerprint"
}

build_release_images() {
  local service image migration
  local skip_migrations=${1:-0}
  local parallel=${MIGRATION_BUILD_PARALLEL:-2}
  if [[ ! $parallel =~ ^[1-4]$ ]]; then
    echo 'MIGRATION_BUILD_PARALLEL must be 1, 2, 3 or 4.' >&2
    return 1
  fi
  local -a targets=() pids=()
  # Read only service names and image references from Compose; never print its resolved secrets.
  local images
  images=$(docker compose --profile provision config --format json | python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
for name in ("frontend", "core", "backend", "minio", "minio-init", "redis-app"):
    if "build" in services[name]:
        print(name, services[name]["image"])
    elif name not in ("minio", "minio-init"):
        raise SystemExit("Missing required build definition: " + name)
')
  while read -r service image; do
    if [[ ${FORCE_BUILD:-0} == 1 ]] || ! docker image inspect "$image" >/dev/null 2>&1; then
      targets+=("$service")
    fi
  done <<< "$images"

  if (( ${#targets[@]} )); then
    printf 'Building changed or missing images: %s\n' "${targets[*]}"
    docker compose --profile provision build --parallel "${targets[@]}"
  else
    echo 'All runtime and provisioning images already exist for this source revision.'
  fi

  if [[ $skip_migrations == 1 ]]; then return; fi
  for service in auth order invitation media; do
    migration=$(migration_image "$service")
    if [[ ${FORCE_BUILD:-0} == 1 ]] || ! docker image inspect "$migration" >/dev/null 2>&1; then
      docker build -f infra/deploy/migrate.Dockerfile -t "$migration" "services/$service-service" &
      pids+=("$!")
      if (( ${#pids[@]} >= parallel )); then
        wait_migration_builds "${pids[@]}" || return 1
        pids=()
      fi
    fi
  done
  wait_migration_builds "${pids[@]}" || return 1
}

# Reap all children, even on failure; never deploy a partially built release.
wait_migration_builds() {
  local pid failed=0
  for pid in "$@"; do
    if ! wait "$pid"; then failed=1; fi
  done
  return "$failed"
}
