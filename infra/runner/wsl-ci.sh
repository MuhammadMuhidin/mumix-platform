#!/usr/bin/env bash
# Run only on the dedicated, trusted WSL runner and its otherwise empty Docker daemon.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
source infra/runner/ci-environment.sh
die(){ echo "::error::$*" >&2; exit 1; }
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == self-hosted &&
   ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]] || die 'Manual self-hosted CI required.'
[[ ${GITHUB_REPOSITORY:-} == MuhammadMuhidin/mumix-platform && ${MUMIX_CI_PRIVATE_REPO:-} == true ]] ||
  die 'Dedicated self-hosted CI requires the private MUMIX repository.'
grep -qi microsoft /proc/sys/kernel/osrelease || die 'WSL kernel required.'
[[ $(id -u) != 0 && -n ${GITHUB_WORKSPACE:-} && -n ${RUNNER_TEMP:-} && "$PWD" == "$(realpath "$GITHUB_WORKSPACE")" ]] ||
  die 'Dedicated non-root Actions checkout required.'
bash infra/runner/wsl-slot-check.sh "${PRODUCT:?}"
docker info >/dev/null
docker compose version >/dev/null
empty_daemon(){
  local containers volumes networks
  containers=$(docker ps -aq)
  volumes=$(docker volume ls -q)
  networks=$(docker network ls --format '{{.Name}}')
  [[ -z "$containers" && -z "$volumes" ]] || die 'Docker daemon contains containers or volumes; use a dedicated clean CI daemon. No resources removed.'
  while IFS= read -r network; do
    case "$network" in bridge|host|none|'') ;; *) die "Non-CI network exists: $network";; esac
  done <<< "$networks"
}
fixture_prefix="mumix-v1-light-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
# Distinct PostgreSQL clusters prevent role, database and cleanup interference.
fixture_port() {
  case "$1" in order) echo 55441 ;; booking) echo 55442 ;; cash) echo 55443 ;; *) return 2 ;; esac
}
selected_products() {
  case "${PRODUCT:-}" in
    all) printf '%s\n' order booking cash ;;
    order|booking|cash) printf '%s\n' "$PRODUCT" ;;
    landing) ;;
    *) return 2 ;;
  esac
}
case "${1:-}" in
  preflight)
    empty_daemon
    bash infra/runner/wsl-slot-check.sh "$PRODUCT" empty
    for cmd in git python3 make curl ss; do command -v "$cmd" >/dev/null; done
    cache="$HOME/.cache/mumix-ci"
    mkdir -p -m 700 "$cache" "$cache/npm" "$cache/trivy" "$cache/browsers" "$cache/xdg"
    printf 'npm_config_cache=%s/npm\nTRIVY_CACHE_DIR=%s/trivy\nPLAYWRIGHT_BROWSERS_PATH=%s/browsers\nXDG_CACHE_HOME=%s/xdg\n' "$cache" "$cache" "$cache" "$cache" >> "$GITHUB_ENV"
    printf 'MUMIX_WSL_CI=1\n' >> "${GITHUB_ENV:?}"
    case "$PRODUCT" in
      landing|cash) scanner_port=53310 ;;
      order) scanner_port=53311 ;;
      booking) scanner_port=53312 ;;
    esac
    printf 'SHARED_SCANNER_DEV_PORT=%s\n' "$scanner_port" >> "$GITHUB_ENV"
    printf 'ready=true\n' >> "${GITHUB_OUTPUT:?}"
    ;;
  start-light)
    ci_disposable
    command -v psql >/dev/null
    selected=$(selected_products)
    for product in $selected; do
      fixture="$fixture_prefix-$product"
      port=$(fixture_port "$product")
      docker run -d --rm --name "$fixture" --label "org.mumix.ci.run=$fixture" \
        --memory=768m --cpus=2 --pids-limit=128 --security-opt=no-new-privileges \
        --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=512m \
        -p "127.0.0.1:$port:5432" -e POSTGRES_PASSWORD=mumix-ci-disposable-fixture \
        postgres:17.12-alpine3.24@sha256:077a1443ef005d4b796aff69027438245e61d5eebc7901c1dd8cbad43b88438f \
        postgres -c "cluster_name=mumix-ci-disposable-$product" -c shared_buffers=64MB -c max_connections=40 >/dev/null
    done
    export PGPASSWORD=mumix-ci-disposable-fixture PGCONNECT_TIMEOUT=3
    for product in $selected; do
      port=$(fixture_port "$product")
      ready=0
      for ((i=0;i<90;i++)); do
        if [[ $(psql -XAt -h 127.0.0.1 -p "$port" -U postgres -d postgres -c 'SHOW cluster_name' 2>/dev/null || :) == "mumix-ci-disposable-$product" ]]; then ready=1; break; fi
        sleep 2
      done
      [[ $ready == 1 ]] || die "Lightweight PostgreSQL fixture failed readiness: $product"
    done
    ;;
  stop-light)
    ci_disposable
    failed=0
    for product in order booking cash; do
      fixture="$fixture_prefix-$product"
      if docker container inspect "$fixture" >/dev/null 2>&1; then
        [[ $(docker inspect --format '{{index .Config.Labels "org.mumix.ci.run"}}' "$fixture") == "$fixture" ]] || die 'Fixture ownership mismatch.'
        docker rm -f "$fixture" >/dev/null || failed=1
      fi
    done
    empty_daemon
    exit "$failed"
    ;;
  start-full)
    ci_disposable
    selected=$(selected_products)
    if [[ -n "$selected" ]]; then
      bash infra/scanner/manage.sh build
      bash infra/scanner/manage.sh start-dev
    fi
    ;;
  stop-full)
    ci_disposable
    selected=$(selected_products)
    failed=0
    if [[ -n "$selected" ]]; then
      bash infra/scanner/manage.sh cleanup-ci-dev || failed=1
    fi
    empty_daemon
    exit "$failed"
    ;;
  assert-clean) ci_disposable; empty_daemon; bash infra/runner/wsl-slot-check.sh "$PRODUCT" empty ;;
  clean-workspace)
    ci_disposable
    empty_daemon
    bash infra/runner/wsl-slot-check.sh "$PRODUCT" empty
    # Only this Actions checkout, after the daemon is clean. Never remove
    # diagnostic state while live resources still require it for recovery.
    git clean -ffdx -- "apps/$PRODUCT"
    ;;
  *) exit 2 ;;
esac
