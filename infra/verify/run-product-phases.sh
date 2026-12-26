#!/usr/bin/env bash
# Sourced by product verification scripts. Runs the full local release suite.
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
  if (( $# != 0 )); then
    echo 'Local release verification takes no arguments; run the script from the product directory.' >&2
    return 2
  fi
  RELEASE_E2E=true
  umask 077
  phase_root=$(mktemp -d)
  phase_current=preflight
  trap phase_local_exit EXIT
  for phase_current in "${PRODUCT_PHASES[@]}"; do
    phase_run "$phase_current"
  done
}
