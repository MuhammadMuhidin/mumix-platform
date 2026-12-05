#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
source infra/deploy/build-images.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export LOG="$tmp/docker.log"
export FORCE_BUILD=0
export MISSING=""
docker() {
  if [[ $1 == compose && $2 == --profile && $4 == config ]]; then
    python3 -c 'import json; print(json.dumps({"services":{s:{"image":s+":test","build":{"context":"fixture"}} for s in ("frontend","core","backend","minio","minio-init","redis-app")}}))'
  elif [[ $1 == image && $2 == inspect ]]; then
    [[ $3 != "$MISSING" ]]
  else
    printf '%s\n' "$*" >> "$LOG"
    if [[ $1 == build && $* == *"${FAIL_BUILD:-no-such-image}"* ]]; then return 42; fi
  fi
}
build_release_images
[[ ! -s "$LOG" ]]
export MISSING=backend:test
build_release_images
grep -Fx 'compose --profile provision build --parallel backend' "$LOG"
[[ $(wc -l < "$LOG") == 1 ]]
: > "$LOG"
export MISSING=redis-app:test
build_release_images
grep -Fx 'compose --profile provision build --parallel redis-app' "$LOG"
[[ $(wc -l < "$LOG") == 1 ]]
: > "$LOG"
export MISSING="$(migration_image order)"
build_release_images
grep -F " -t $MISSING services/order-service" "$LOG"
[[ $(wc -l < "$LOG") == 1 ]]
: > "$LOG"
export MISSING=""
export FORCE_BUILD=1
build_release_images
[[ $(wc -l < "$LOG") == 5 ]]
for service in auth order invitation media; do
  grep -F " -t $(migration_image "$service") services/$service-service" "$LOG"
done
export FAIL_BUILD=services/order-service
if build_release_images; then
  echo 'Expected migration build failure' >&2
  exit 1
fi
unset FAIL_BUILD
if MIGRATION_BUILD_PARALLEL=0 build_release_images; then
  echo 'Expected invalid parallelism to fail' >&2
  exit 1
fi
echo 'Selective image build regression tests passed.'
