#!/usr/bin/env bash
# Run on a disposable checkout/host with Docker and Node 24, never a production DB.
set -euo pipefail
cd "$(dirname "$0")/.."
stage=preflight
owned=0
finish(){
  local result=$?
  trap - EXIT
  if (( owned )); then
    if ! bash infra/local.sh --profile provision down --volumes --remove-orphans; then result=1; fi
  fi
  if (( result )); then printf 'FAIL: %s (exit %s)\n' "$stage" "$result" >&2; else printf 'PASS: all Order release gates\n'; fi
  exit "$result"
}
trap finish EXIT
step(){ stage=$1; shift; printf '\n=== %s ===\n' "$stage"; "$@"; }
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo 'Node 24 required'; exit 1; }
docker info >/dev/null
docker compose version
[[ ! -e .local ]] || { echo 'Use a fresh checkout: .local already exists'; exit 1; }
# Check ownership under the lock. Capture command status before testing output.
exec 9>"${TMPDIR:-/tmp}/mumix-order-release-verify.lock"
flock -n 9 || { echo 'Another verification is running'; exit 1; }
filter=label=com.docker.compose.project=order-dev
for kind in volume network; do
  resources=$(docker "$kind" ls -q --filter "$filter")
  [[ -z "$resources" ]] || { echo "Existing order-dev $kind"; exit 1; }
done
containers=$(docker ps -aq --filter "$filter")
[[ -z "$containers" ]] || { echo 'Existing order-dev containers'; exit 1; }
changes=$(git status --porcelain -- . ../../.github/scripts)
[[ -z "$changes" ]] || { echo 'Commit changes before verifying the release revision'; exit 1; }
step dependencies npm ci
step lint npm run lint
step typecheck npm run typecheck
step unit npm run test:unit
step build npm run build
step sql bash tests/integration/run.sh
step operator python3 -B infra/test-ops.py
step config make config
owned=1
step stack make dev
step readiness curl --fail --silent --show-error http://localhost:3140/api/health/ready
step browser-install npx playwright install --with-deps chromium
step browser bash tests/e2e/run.sh
step dependency-audit npm audit --audit-level=high
step source-scan bash ../../.github/scripts/scan-source.sh order
stage=image-scan
image_list=$(bash infra/local.sh --profile provision config --images | sort -u)
mapfile -t images <<<"$image_list"
[[ ${#images[@]} -eq 4 ]] || { printf 'Unexpected image count: %s\n' "${#images[@]}"; exit 1; }
step image-scan bash ../../.github/scripts/scan-images.sh "${images[@]}"
stage=completed
