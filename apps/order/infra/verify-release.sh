#!/usr/bin/env bash
# Run only on a disposable checkout/host, never a production database.
set -euo pipefail
cd "$(dirname "$0")/.."
phase_product=order
source ../../infra/verify/run-product-phases.sh
source ../../infra/verify/ci-scope.sh
phase_preflight() {
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo 'Node 24 required'; exit 1; }
docker info >/dev/null
docker compose version
[[ ! -e .local ]] || { echo 'Use a fresh checkout: .local already exists'; exit 1; }
# Check ownership under the lock. Capture command status before testing output.
exec 9>"${TMPDIR:-/tmp}/mumix-order-release-verify.lock"
flock -n 9 || { echo 'Another verification is running'; exit 1; }
filter=label=com.docker.compose.project=order-dev
for kind in network; do
  resources=$(docker "$kind" ls -q --filter "$filter")
  [[ -z "$resources" ]] || { echo "Existing order-dev $kind"; exit 1; }
done
if [[ -n ${MUMIX_CI_VOLUME_ID:-} ]]; then
  ci_check_retained_volumes order-dev
else
  resources=$(docker volume ls -q --filter "$filter")
  [[ -z "$resources" ]] || { echo 'Existing order-dev volume'; exit 1; }
fi
containers=$(docker ps -aq --filter "$filter")
[[ -z "$containers" ]] || { echo 'Existing order-dev containers'; exit 1; }
changes=$(git status --porcelain -- . ../../infra/verify)
[[ -z "$changes" ]] || { echo 'Commit changes before verifying the release revision'; exit 1; }
}
phase_install() {
npm ci
}
phase_lint() {
npm run lint
}
phase_typecheck() {
npm run typecheck
}
phase_unit() {
npm run test:unit
python3 -B infra/test-ops.py
}
phase_build() {
npm run build
make build
}
phase_integration() {
bash tests/integration/run.sh
touch "$phase_root/owned"
make start-dev
# Exercise production operator functions against the owned disposable stack.
ORDER_TEST_ADMIN_FILE="$phase_root/admin-username" python3 -B infra/test-runtime.py
curl --fail --silent --show-error http://localhost:3140/api/health/ready
# Assert rendered pages, not only health endpoints.
curl --fail --silent --show-error --max-time 45 "http://localhost:3140/" | python3 -B ../../infra/http/assert-page.py footer
curl --fail --silent --show-error --max-time 45 "http://localhost:3140/login" | python3 -B ../../infra/http/assert-page.py login
bash infra/local.sh exec -T frontend node --input-type=module < ../../infra/scanner/probe.mjs
}
phase_e2e() {
if [[ ${MUMIX_UBUNTU_CI:-} == 1 ]]; then npx playwright install chromium; else npx playwright install --with-deps chromium; fi
ORDER_TEST_ADMIN_FILE="$phase_root/admin-username" bash tests/e2e/run.sh
}
phase_dependency() {
npm audit --audit-level=high
}
phase_source() {
bash ../../infra/verify/scan-source.sh order
}
phase_image() {
image_list=$(bash infra/local.sh --profile provision config --images | sort -u)
mapfile -t images <<<"$image_list"
[[ ${#images[@]} -eq 4 ]] || { printf 'Unexpected image count: %s\n' "${#images[@]}"; exit 1; }
bash ../../infra/verify/scan-images.sh "${images[@]}" "${SHARED_SCANNER_IMAGE:-shared-scanner:20261217-shared1}"
}
phase_cleanup() {
if [[ -f $phase_root/owned ]]; then
  bash infra/local.sh --profile provision down --remove-orphans
fi
}
run_product_phases
