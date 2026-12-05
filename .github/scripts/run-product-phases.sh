#!/usr/bin/env bash
# Sourced by product verification scripts; CI uses private, revision-bound phase state.
PRODUCT_PHASES=(preflight install lint typecheck unit build integration e2e dependency source image)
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
  [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && -n ${RUNNER_TEMP:-} ]] || {
    echo 'Individual phases require a disposable GitHub-hosted runner' >&2
    return 2
  }
  umask 077
  phase_root="$RUNNER_TEMP/mumix-$phase_product-phases"
  local requested=$2 index=-1 i
  if [[ $requested == cleanup ]]; then
    if [[ -d $phase_root && ! -L $phase_root ]]; then phase_dispose; fi
    return
  fi
  for i in "${!PRODUCT_PHASES[@]}"; do
    if [[ ${PRODUCT_PHASES[$i]} == "$requested" ]]; then index=$i; break; fi
  done
  (( index >= 0 )) || { echo 'Unknown phase' >&2; return 2; }
  if (( index == 0 )); then
    mkdir -m 700 -- "$phase_root"
    git rev-parse HEAD > "$phase_root/revision"
  else
    [[ -d $phase_root && ! -L $phase_root && -f $phase_root/revision ]]
    [[ $(cat "$phase_root/revision") == "$(git rev-parse HEAD)" ]]
    [[ $(cat "$phase_root/completed") == "${PRODUCT_PHASES[$((index-1))]}" ]] || {
      echo 'Previous verification phase did not complete' >&2; return 2;
    }
  fi
  phase_run "$requested"
  printf '%s\n' "$requested" > "$phase_root/completed"
}
