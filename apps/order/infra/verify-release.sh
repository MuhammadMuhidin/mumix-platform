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
for kind in volume network; do
  [[ -z "$(docker "$kind" ls -q --filter label=com.docker.compose.project=order-dev)" ]] || { echo 'Existing order-dev resources; refusing to modify them'; exit 1; }
done
[[ -z "$(docker ps -aq --filter label=com.docker.compose.project=order-dev)" ]] || { echo 'Existing order-dev containers'; exit 1; }
# A global host lock prevents two copies of this verifier claiming the same dev project.
exec 9>"${TMPDIR:-/tmp}/mumix-order-release-verify.lock"
flock -n 9 || { echo 'Another verification is running'; exit 1; }
# Repeat checks after acquiring the lock.
[[ -z "$(docker volume ls -q --filter label=com.docker.compose.project=order-dev)" && -z "$(docker network ls -q --filter label=com.docker.compose.project=order-dev)" && -z "$(docker ps -aq --filter label=com.docker.compose.project=order-dev)" ]] || exit 1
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
mapfile -t images < <(bash infra/local.sh --profile provision config --images | sort -u)
[[ ${#images[@]} -eq 4 ]] || { printf 'Unexpected image count: %s\n' "${#images[@]}"; exit 1; }
step image-scan bash ../../.github/scripts/scan-images.sh "${images[@]}"
stage=completed
