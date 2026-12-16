#!/usr/bin/env bash
# Full CI product phases, invoked by the common parallel coordinator.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../../apps/order"
source ../../infra/runner/ci-environment.sh
ci_disposable
export NEXT_TELEMETRY_DISABLED=1 CI_RUN_E2E=true
case "${1:-}" in
  setup)
# 01 · Setup — Preflight
printf '%s\n' '=== Setup — Preflight ==='
(
bash infra/verify-release.sh --ci-phase preflight
)

# 01 · Setup — Install locked dependencies
printf '%s\n' '=== Setup — Install locked dependencies ==='
(
bash infra/verify-release.sh --ci-phase install
)
    ;;
  lint)
# 02 · Lint
printf '%s\n' '=== Lint ==='
(
bash infra/verify-release.sh --ci-phase lint
)
    ;;
  typecheck)
# 03 · Typecheck
printf '%s\n' '=== Typecheck ==='
(
bash infra/verify-release.sh --ci-phase typecheck
)
    ;;
  unit)
# 04 · Unit test
printf '%s\n' '=== Unit test ==='
(
bash infra/verify-release.sh --ci-phase unit
)
    ;;
  build)
# 05 · Production build
printf '%s\n' '=== Production build ==='
(
bash infra/verify-release.sh --ci-phase build
)
    ;;
  integration)
# 06 · Database and service integration
printf '%s\n' '=== Database and service integration ==='
(
bash infra/verify-release.sh --ci-phase integration
)
    ;;
  e2e)
bash infra/verify-release.sh --ci-phase e2e
    ;;
  security)
failed=0
# 07 · Dependency audit
printf '%s\n' '=== Dependency audit ==='
bash infra/verify-release.sh --ci-phase dependency || failed=1

# 07 · SAST, secrets and configuration
printf '%s\n' '=== SAST, secrets and configuration ==='
bash infra/verify-release.sh --ci-phase source || failed=1

# 07 · Image scan
printf '%s\n' '=== Image scan ==='
bash infra/verify-release.sh --ci-phase image || failed=1

exit "$failed"
    ;;
  cleanup)
# 08 · Cleanup isolated test resources
printf '%s\n' '=== Cleanup isolated test resources ==='
(
bash infra/verify-release.sh --ci-phase cleanup
)
    ;;
  *) exit 2 ;;
esac
