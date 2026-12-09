#!/usr/bin/env bash
# Run only on a disposable checkout/host, never a production database.
set -euo pipefail
cd "$(dirname "$0")/.."
phase_product=order
# CI only: report every independent tail gate; each failing phase still exits nonzero.
phase_collect_tail_failures=true
source ../../.github/scripts/run-product-phases.sh
phase_preflight() {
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
# Exercise the real operator image even when browser E2E is disabled.
# Only the freshly provisioned, owned order-dev database is touched.
admin_user="ci-admin-$(node -p 'require("node:crypto").randomBytes(6).toString("hex")')"
admin_password="$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')"
printf '%s' "$admin_password" | bash infra/local.sh --profile provision run --rm -T --no-deps migrate scripts/admin.mjs "$admin_user"
admin_password="$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')"
printf '%s' "$admin_password" | bash infra/local.sh --profile provision run --rm -T --no-deps --pull never migrate scripts/admin.mjs "$admin_user" reset-password
unset admin_password
curl --fail --silent --show-error http://localhost:3140/api/health/ready
bash infra/local.sh exec -T frontend node --input-type=module < ../../infra/scanner/probe.mjs
}
phase_e2e() {
npx playwright install --with-deps chromium
bash tests/e2e/run.sh
}
phase_dependency() {
npm audit --audit-level=high
}
phase_source() {
bash ../../.github/scripts/scan-source.sh order
}
phase_image() {
image_list=$(bash infra/local.sh --profile provision config --images | sort -u)
mapfile -t images <<<"$image_list"
[[ ${#images[@]} -eq 4 ]] || { printf 'Unexpected image count: %s\n' "${#images[@]}"; exit 1; }
bash ../../.github/scripts/scan-images.sh "${images[@]}" shared-scanner:20261209-shared1
}
phase_cleanup() {
if [[ -f $phase_root/owned ]]; then
  bash infra/local.sh --profile provision down --volumes --remove-orphans
fi
if [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then
  bash ../../infra/scanner/manage.sh cleanup-ci-dev
fi
}
run_product_phases "$@"
