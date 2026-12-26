#!/usr/bin/env bash
# Run only on the dedicated, trusted Ubuntu native runner and its otherwise empty Docker daemon.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
source infra/runner/ci-environment.sh
die(){ echo "::error::$*" >&2; exit 1; }
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == self-hosted &&
   ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]] || die 'Manual self-hosted CI required.'
[[ $(id -u) != 0 && -n ${GITHUB_WORKSPACE:-} && -n ${RUNNER_TEMP:-} && "$PWD" == "$(realpath "$GITHUB_WORKSPACE")" ]] ||
  die 'Dedicated non-root Actions checkout required.'
[[ -z ${DOCKER_HOST:-} && -z ${DOCKER_CONTEXT:-} ]] || die 'Remote/overridden Docker endpoint rejected.'
[[ $(docker context inspect --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]] ||
  die 'Dedicated local Docker socket required.'
docker info >/dev/null
docker compose version >/dev/null
[[ $(git rev-parse HEAD) == "${GITHUB_SHA:?}" ]] || die "Unexpected checkout revision."
daemon_id=$(docker info --format '{{.ID}}')
[[ -n $daemon_id ]] || die "Missing local Docker daemon identity."
case "${1:-}" in
  prepare) ;;
  *) if [[ ${MUMIX_CI_PARALLEL:-} == 1 || ${1:-} == finish ]]; then
       [[ $daemon_id == "${MUMIX_CI_DAEMON_ID:?}" ]] || die "Runner must use the same dedicated daemon as Preparation."
     fi ;;
esac
empty_daemon(){
  local containers volumes networks
  containers=$(docker ps --all --no-trunc --format '{{.ID}} {{.Names}}')
  volumes=$(docker volume ls --format '{{.Name}}')
  networks=$(docker network ls --format '{{.Name}}')
  if [[ -n "$containers" || -n "$volumes" ]]; then
    printf 'Docker containers remaining after CI cleanup:\n' >&2
    docker ps --all --no-trunc --format 'table {{.ID}}\t{{.Names}}\t{{.Status}}\t{{.Labels}}' >&2
    printf 'Docker volumes remaining after CI cleanup:\n' >&2
    docker volume ls >&2
    die 'Docker daemon contains containers or volumes; inspect the exact resources above. No resources removed.'
  fi
  while IFS= read -r network; do
    case "$network" in bridge|host|none|'') ;; *) die "Non-CI network exists: $network";; esac
  done <<< "$networks"
}
# A shared daemon is dedicated to CI. Preparation/Finish check its global
# state; product jobs may only inspect or remove their own resource namespace.
product_clean(){
  local kind names pattern labelled
  case "$PRODUCT" in
    landing) pattern='^(landing([_-]|$)|proxy$)' ;;
    order) pattern='^(order-dev([_-]|$)|order-test-|shared-ci-order([_-]|$))' ;;
    booking) pattern='^(booking-test-|shared-ci-booking([_-]|$))' ;;
    cash) pattern='^(cash-dev([_-]|$)|shared-ci-cash([_-]|$))' ;;
    kos|laundry|absen) pattern="^($PRODUCT-test-|shared-ci-$PRODUCT([_-]|$))" ;;
    shared) pattern='^shared-ci-shared([_-]|$)' ;;
    *) die 'Invalid product namespace.' ;;
  esac
  for kind in container volume network; do
    case "$kind" in
      container)
        names=$(docker ps -a --format '{{.Names}}') || die 'Cannot enumerate containers.'
        labelled=$(docker ps -aq --filter "label=org.mumix.ci.product=$PRODUCT") || die 'Cannot inspect labelled containers.'
        [[ -z $labelled ]] || die "Residual $PRODUCT labelled containers."
        ;;
      volume|network)
        names=$(docker "$kind" ls --format '{{.Name}}') || die "Cannot enumerate $kind."
        ;;
    esac
    if grep -Eq "$pattern" <<< "$names"; then
      die "Residual $PRODUCT $kind resources. Inspect only this product."
    fi
  done
}
parallel_environment(){
  local port cache
  case "$PRODUCT" in
    landing) port=0 ;;
    cash) port=53310 ;;
    order) port=53311 ;;
    booking) port=53312 ;;
    kos) port=53314 ;; laundry) port=53315 ;; absen) port=53316 ;;
    shared) port=53313 ;;
    *) die 'Unknown CI product.' ;;
  esac
  cache="$HOME/.cache/mumix-ci/$PRODUCT"
  mkdir -p "$cache/npm" "$cache/trivy" "$cache/browsers" "$cache/xdg"
  printf 'MUMIX_CI_SCANNER_NETWORK=shared-ci-%s_scanner\n' "$PRODUCT"
  printf 'MUMIX_CI_SCANNER_IMAGE=shared-scanner:20261217-shared1-ci-%s\n' "$PRODUCT"
  printf 'MUMIX_CI_SCANNER_PORT=%s\n' "$port"
  printf 'npm_config_cache=%s/npm\nTRIVY_CACHE_DIR=%s/trivy\nPLAYWRIGHT_BROWSERS_PATH=%s/browsers\nXDG_CACHE_HOME=%s/xdg\n' "$cache" "$cache" "$cache" "$cache"
}
verify_clean(){
  if [[ ${MUMIX_CI_PARALLEL:-} == 1 ]]; then product_clean; else empty_daemon; fi
}
selected_products() {
  case "${PRODUCT:-}" in
    all) printf '%s\n' order booking cash kos laundry absen ;;
    order|booking|cash|kos|laundry|absen|shared) printf '%s\n' "$PRODUCT" ;;
    landing) ;;
    *) return 2 ;;
  esac
}
case "${1:-}" in
  prepare)
    empty_daemon
    printf 'daemon=%s\n' "$daemon_id" >> "${GITHUB_OUTPUT:?}"
    ;;
  finish)
    empty_daemon
    ;;
  preflight)
    verify_clean
    if [[ ${MUMIX_CI_PARALLEL:-} == 1 ]]; then
      command -v ss >/dev/null
      case "$PRODUCT" in
        landing) ports=(3180) ;; order) ports=(3140 53311) ;;
        booking) ports=(3151 53312) ;; cash) ports=(3000 55432 59000 53310) ;;
        kos) ports=(3161 53314) ;; laundry) ports=(3171 53315) ;; absen) ports=(3181 53316) ;;
        shared) ports=(53313) ;; *) die "Unknown product." ;;
      esac
      for port in "${ports[@]}"; do
        listeners=$(ss -H -ltn "sport = :$port") || die "Cannot check reserved port $port."
        [[ -z $listeners ]] || die "Reserved CI port $port is already in use."
      done
    fi
    for cmd in git python3 make curl; do command -v "$cmd" >/dev/null; done
    printf 'MUMIX_UBUNTU_CI=1\n' >> "${GITHUB_ENV:?}"
    if [[ ${MUMIX_CI_PARALLEL:-} == 1 ]]; then parallel_environment >> "$GITHUB_ENV"; fi
    printf 'ready=true\n' >> "${GITHUB_OUTPUT:?}"
    ;;
  start-full)
    ci_disposable
    selected=$(selected_products)
    if [[ -n "$selected" && ! "$PRODUCT" =~ ^(kos|laundry|absen)$ ]]; then
      bash infra/scanner/manage.sh build
      bash infra/scanner/manage.sh start-dev
    fi
    ;;
  stop-full)
    ci_disposable
    selected=$(selected_products)
    failed=0
    if [[ -n "$selected" && ! "$PRODUCT" =~ ^(kos|laundry|absen)$ ]]; then
      bash infra/scanner/manage.sh cleanup-ci-dev || failed=1
    fi
    verify_clean
    exit "$failed"
    ;;
  assert-clean) ci_disposable; verify_clean ;;
  *) exit 2 ;;
esac