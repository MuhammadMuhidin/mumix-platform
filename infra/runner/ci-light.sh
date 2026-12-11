#!/usr/bin/env bash
# Source-only gates. Never call product release scripts: they access Docker.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
root=$PWD
[[ "${RUNNER_ENVIRONMENT:-}" == self-hosted && "${MUMIX_CI_RUNNER:-}" == 1 ]]
[[ "$(id -u)" == 1001 && "$HOME" == /home/runner && ! -S /var/run/docker.sock ]]
[[ "$(node --version)" == v24.22.3 ]]
[[ "$(pnpm --version)" == 11.25.0 ]]
export CI=true NODE_OPTIONS=--max-old-space-size=1536 npm_config_cache=/home/runner/.npm
export NEXT_TELEMETRY_DISABLED=1
# All app checks run sequentially and only on disposable ephemeral checkout.
stage="${1:-}"
product="${2:-}"
case "$stage" in setup|lint|typecheck|unit|integration|security|cleanup|cleanup-all|wedding-all) ;; *) exit 2;; esac
case "$product" in landing|wedding|order|booking|cash) ;; *) exit 2;; esac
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
  rm -rf -- /home/runner/.npm
}
if [[ "$stage" == cleanup-all ]]; then
  # Extra cleanup is restricted to the disposable Actions checkout.
  [[ "$root" == /home/runner/_work/* && "$root" == "${GITHUB_WORKSPACE:-}" ]]
  bash "$root/infra/runner/ci-light.sh" cleanup "$product"
  git -C "$root" clean -ffdx -- "apps/$product"
  rm -rf -- /home/runner/.npm /home/runner/.pnpm-store /home/runner/.cache
  case "$product" in
    wedding|order|booking|cash) bash "$root/infra/runner/integration.sh" "cleanup-$product" ;;
  esac
  exit 0
fi
cd "apps/$product"
if [[ "$product" == wedding ]]; then
  [[ "$stage" == wedding-all || "$stage" == cleanup ]] || exit 2
  if [[ "$stage" == wedding-all ]]; then
    for service in auth-service order-service invitation-service media-service web-frontend; do
      cd "$root/apps/wedding/services/$service"
      echo "::group::Wedding $service (source and integration)"
      echo "=== Setup ==="
      pnpm install --frozen-lockfile --ignore-scripts --store-dir /home/runner/.pnpm-store
      echo "=== Lint ==="
      pnpm run lint
      echo "=== Typecheck ==="
      pnpm run typecheck
      echo "=== Unit Test (including static dependency analysis) ==="
      pnpm run knip
      pnpm run test --exclude '**/*.integration.test.ts'
      echo "=== Integration Test ==="
      case "$service" in
        auth-service) bash "$root/infra/runner/integration.sh" wedding-auth ;;
        order-service|invitation-service|media-service) pnpm run test .integration.test.ts ;;
        web-frontend) echo "::notice::No service database integration for Wedding web-frontend." ;;
      esac
      echo "=== Security Audit ==="
      pnpm audit --audit-level high
      echo "=== Cleanup ==="
      rm -rf -- node_modules .next
      rm -rf -- /home/runner/.pnpm-store /home/runner/.cache
      echo "::endgroup::"
    done
    exit 0
  fi
  for service in auth-service order-service invitation-service media-service web-frontend; do
    cd "$root/apps/wedding/services/$service"
    rm -rf -- node_modules .next
  done
  exit
fi
case "$stage" in
  setup)
    npm_install
    if [[ "$product" == landing ]]; then npm_install --prefix tooling; fi
    ;;
  lint) NODE_OPTIONS=--max-old-space-size=1024 npm run lint ;;
  typecheck) npm run typecheck ;;
  unit)
    case "$product" in
      landing) node --test tests/copyright-year.test.mjs tests/media.test.mjs tests/navigation.test.mjs tests/scroll-reveal.test.mjs ;;
      order) npm run test:unit; python3 -B infra/test-ops.py ;;
      booking) python3 -B infra/test-ops.py; npm test ;;
      cash) make test-unit ;;
    esac ;;
  integration)
    case "$product" in
      order|booking|cash) bash "$root/infra/runner/integration.sh" "$product" ;;
      landing) echo "::notice::Landing built-output integration requires a build." ;;
    esac
    ;;
  security)
    npm audit --audit-level=high
    if [[ "$product" == landing ]]; then npm audit --prefix tooling --audit-level=high; fi
    if [[ "$product" == cash ]]; then npm audit --prefix infra/operator --audit-level=high; fi
    ;;
  cleanup)
    rm -rf -- node_modules .next /home/runner/.npm /home/runner/.cache
    if [[ "$product" == landing ]]; then rm -rf -- tooling/node_modules; fi
    ;;
esac
