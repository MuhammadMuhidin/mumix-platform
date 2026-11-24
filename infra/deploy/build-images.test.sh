#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
source infra/deploy/build-images.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export LOG="$tmp/docker.log"
export FORCE_BUILD=0
export MISSING=""
docker() {
  if [[ $1 == compose && $2 == --profile && $4 == config ]]; then
    python3 -c 'import json; print(json.dumps({"services":{s:{"image":s+":test"} for s in ("web-frontend","auth-service","order-service","invitation-service","media-service","minio","minio-init")}}))'
  elif [[ $1 == image && $2 == inspect ]]; then
    [[ $3 != "$MISSING" ]]
  else
    printf '%s\n' "$*" >> "$LOG"
  fi
}
build_release_images
[[ ! -s "$LOG" ]]
export MISSING=media-service:test
build_release_images
grep -Fx 'compose --profile provision build --parallel media-service' "$LOG"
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
echo 'Selective image build regression tests passed.'
