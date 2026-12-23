#!/usr/bin/env bash
# Source-only gates. Never call product release scripts: they access Docker.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
root=$PWD
source "$root/infra/runner/ci-environment.sh"
if [[ ${MUMIX_UBUNTU_CI:-} == 1 ]]; then
  ci_disposable
  [[ "$root" == "$(realpath "${GITHUB_WORKSPACE:?}")" && -n ${RUNNER_TEMP:-} && $(id -u) != 0 ]]
  npm_config_cache="$RUNNER_TEMP/mumix-v1-npm-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}-${2:?}"
else
  [[ "${RUNNER_ENVIRONMENT:-}" == self-hosted && "${MUMIX_CI_RUNNER:-}" == 1 ]]
  [[ "$(id -u)" == 1001 && "$HOME" == /home/runner && ! -S /var/run/docker.sock ]]
  npm_config_cache=/home/runner/.npm
fi
[[ "$(node --version)" == v24.24.0 ]]
export CI=true NODE_OPTIONS=--max-old-space-size=1536 npm_config_cache
export NEXT_TELEMETRY_DISABLED=1
# Each product retains ordered stages; products run independently.
stage="${1:-}"
product="${2:-}"
case "$stage" in setup|lint|typecheck|unit|integration|security|cleanup|cleanup-all) ;; *) exit 2;; esac
case "$product" in landing|order|booking|cash|kos|laundry|absen) ;; *) exit 2;; esac
source "$root/infra/runner/memory.sh"
oom_before=$(memory_oom_kills)
memory_snapshot "$product/$stage start"
finish_stage(){
  local status="$1" after
  trap - EXIT
  memory_snapshot "$product/$stage end"
  after=$(memory_oom_kills)
  memory_stage_result "$status" "$oom_before" "$after" || status=$?
  exit "$status"
}
# cleanup-all invokes cleanup as a child. Do not double-count earlier stages.
trap 'finish_stage "$?"' EXIT
npm_install(){
  # Limit simultaneous downloads and V8 heap for install processes. The tmpfs
  # cache and node_modules both count against the runner's cgroup RAM.
  NODE_OPTIONS=--max-old-space-size=1024 npm ci --no-audit --no-fund --maxsockets=4 "$@"
  rm -rf -- "$npm_config_cache"
}
if [[ "$stage" == cleanup-all ]]; then
  # Extra cleanup is restricted to the disposable Actions checkout.
  if [[ ${MUMIX_UBUNTU_CI:-} != 1 ]]; then [[ "$root" == /home/runner/_work/* && "$root" == "${GITHUB_WORKSPACE:-}" ]]; fi
  bash "$root/infra/runner/ci-light.sh" cleanup "$product"
  git -C "$root" clean -ffdx -- "apps/$product"
  rm -rf -- "$npm_config_cache"
  if [[ ${MUMIX_UBUNTU_CI:-} != 1 ]]; then rm -rf -- /home/runner/.cache; fi
  case "$product" in
    order|booking|cash|kos|laundry|absen) bash "$root/infra/runner/integration.sh" "cleanup-$product" ;;
  esac
  exit 0
fi
cd "apps/$product"
case "$stage" in
  setup)
    npm_install
    if [[ "$product" == landing ]]; then npm_install --prefix tooling; fi
    ;;
  lint) NODE_OPTIONS=--max-old-space-size=1024 npm run lint ;;
  typecheck) npm run typecheck ;;
  unit)
    case "$product" in
      landing) node --test tests/copyright-year.test.mjs tests/navigation.test.mjs tests/scroll-reveal.test.mjs ;;
      order) npm run test:unit; python3 -B infra/test-ops.py ;;
      booking) python3 -B infra/test-ops.py; npm test ;;
      kos|laundry|absen) npm test ;;
      cash) make test-unit ;;
    esac ;;
  integration)
    case "$product" in
      order|booking|cash|kos|laundry|absen) bash "$root/infra/runner/integration.sh" "$product" ;;
      landing) echo "::notice::Landing built-output integration requires a build." ;;
    esac
    ;;
  security)
    npm audit --audit-level=high
    if [[ "$product" == landing ]]; then npm audit --prefix tooling --audit-level=high; fi
    if [[ "$product" == cash ]]; then npm audit --prefix infra/operator --audit-level=high; fi
    ;;
  cleanup)
    rm -rf -- node_modules .next "$npm_config_cache"
    if [[ ${MUMIX_UBUNTU_CI:-} != 1 ]]; then rm -rf -- /home/runner/.cache; fi
    if [[ "$product" == landing ]]; then rm -rf -- tooling/node_modules; fi
    ;;
esac
