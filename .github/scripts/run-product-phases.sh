#!/usr/bin/env bash
# Sourced by product verification scripts; CI uses private, revision-bound phase state.
source "$(dirname -- "${BASH_SOURCE[0]}")/../../infra/runner/ci-environment.sh"
PRODUCT_PHASES=(preflight install lint typecheck unit build integration e2e dependency source image)
# Use pass-through environment variables so docker compose arguments never
# contain generated passwords. Limit exports to the disposable test process.
run_tenant_integration() (
  local key control tenant secret
  case "$phase_product" in
    kos|laundry) key=PRIVATE_TOKEN_SECRET ;;
    absen) key=ATTENDANCE_QR_SECRET ;;
    *) return 1 ;;
  esac
  [[ $project =~ ^${phase_product}-test-[a-f0-9]{12}$ && $db == "${phase_product}_test_${project##*-}" ]] || return 1
  control=$(sed -n 's/^CONTROL_PASSWORD=//p' "$envfile")
  tenant=$(sed -n 's/^TENANT_PASSWORD=//p' "$envfile")
  secret=$(sed -n "s/^${key}=//p" "$envfile")
  [[ $control =~ ^[0-9a-f]{64}$ && $tenant =~ ^[0-9a-f]{64}$ && $secret =~ ^[0-9a-f]{64}$ ]] || return 1
  [[ $control != "$tenant" && $secret != "$control" && $secret != "$tenant" ]] || return 1
  export CONTROL_DATABASE_URL="postgresql://${phase_product}_control:$control@$project-postgres:5432/$db"
  export TENANT_DATABASE_URL="postgresql://${phase_product}_tenant:$tenant@$project-postgres:5432/$db"
  export "$key=$secret"
  dc --profile provision run --rm -T --no-deps -e PRODUCT_TEST_ONLY=1 \
    -e CONTROL_DATABASE_URL -e TENANT_DATABASE_URL -e "$key" \
    migrate --test --test-concurrency=1 'tests/integration/*.test.mjs'
)
phase_run() {
  printf '\n=== %s ===\n' "$1"
  "phase_$1"
}
phase_dispose() {
  local rc=0
  phase_cleanup || rc=$?
  rm -rf -- "$phase_root" || rc=1
  return "$rc"
}
phase_local_exit() {
  local rc=$?
  trap - EXIT
  phase_dispose || rc=1
  if (( rc )); then printf 'FAIL: %s (exit %s)\n' "$phase_current" "$rc" >&2
  else printf 'PASS: all %s release gates\n' "$phase_product"; fi
  exit "$rc"
}
run_product_phases() {
  if (( $# == 0 )); then
    CI_RUN_E2E=true
    umask 077
    phase_root=$(mktemp -d)
    phase_current=preflight
    trap phase_local_exit EXIT
    for phase_current in "${PRODUCT_PHASES[@]}"; do
      phase_run "$phase_current"
    done
    return
  fi
  [[ $# == 2 && $1 == --ci-phase ]] || { echo 'Invalid verification argument' >&2; return 2; }
  { ci_disposable && [[ -n ${RUNNER_TEMP:-} ]]; } || {
    echo 'Individual phases require a disposable CI runner' >&2
    return 2
  }
  # Manual release/local verification retains E2E; routine CI has no browser phase.
  CI_RUN_E2E=${CI_RUN_E2E:-true}
  case $CI_RUN_E2E in
    true) ;;
    false) PRODUCT_PHASES=(preflight install lint typecheck unit build integration dependency source image) ;;
    *) echo 'Invalid CI_RUN_E2E' >&2; return 2 ;;
  esac
  umask 077
  phase_root="$RUNNER_TEMP/mumix-$phase_product-phases"
  local requested=$2 index=-1 i collect_tail=false rc
  if [[ $requested == cleanup ]]; then
    if [[ -d $phase_root && ! -L $phase_root ]]; then phase_dispose; fi
    return
  fi
  for i in "${!PRODUCT_PHASES[@]}"; do
    if [[ ${PRODUCT_PHASES[$i]} == "$requested" ]]; then index=$i; break; fi
  done
  (( index >= 0 )) || { echo 'Unknown phase' >&2; return 2; }
  # Order may collect independent E2E/security failures after successful integration.
  # Never change the local verifier or any other product's fail-fast behavior.
  if [[ ${phase_collect_tail_failures:-false} == true && $phase_product == order ]] && (( index >= 7 )); then
    collect_tail=true
  fi
  if (( index == 0 )); then
    mkdir -m 700 -- "$phase_root"
    git rev-parse HEAD > "$phase_root/revision"
    printf '%s\n' "$CI_RUN_E2E" > "$phase_root/browser-mode"
  else
    [[ -d $phase_root && ! -L $phase_root && -f $phase_root/revision ]]
    [[ $(cat "$phase_root/revision") == "$(git rev-parse HEAD)" ]]
    [[ -f $phase_root/browser-mode && $(cat "$phase_root/browser-mode") == "$CI_RUN_E2E" ]] || {
      echo 'Browser verification mode changed within the same run' >&2; return 2;
    }
    local predecessor="$phase_root/completed"
    if [[ $collect_tail == true ]]; then
      [[ -f $phase_root/integration-ok ]] || { echo 'Integration did not succeed' >&2; return 2; }
      predecessor="$phase_root/attempted"
    fi
    [[ -f $predecessor && $(cat "$predecessor") == "${PRODUCT_PHASES[$((index-1))]}" ]] || {
      echo 'Previous verification phase did not complete or run in order' >&2; return 2;
    }
  fi
  if [[ $collect_tail == true ]]; then
    # Run in its own shell: do not suppress errexit within multi-command phases.
    set +e
    ( set -euo pipefail; phase_run "$requested" )
    rc=$?
    set -e
    printf '%s\n' "$requested" > "$phase_root/attempted"
    if (( rc )); then return "$rc"; fi
  else
    phase_run "$requested"
    if [[ ${phase_collect_tail_failures:-false} == true && $phase_product == order && $requested == integration ]]; then
      touch "$phase_root/integration-ok"
      printf '%s\n' "$requested" > "$phase_root/attempted"
    fi
  fi
  printf '%s\n' "$requested" > "$phase_root/completed"
}
