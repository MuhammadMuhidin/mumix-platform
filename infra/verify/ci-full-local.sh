#!/usr/bin/env bash
set -euo pipefail

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
source "$root/infra/verify/ci-scope.sh"
if [[ ${1:-} == --stage ]]; then
  configure_ci_scope "${CI_PRODUCT:-}"
elif [[ $# == 0 ]]; then
  CI_PRODUCT=
  configure_ci_scope "$CI_PRODUCT"
elif [[ $# == 2 && $1 == --product ]]; then
  CI_PRODUCT=$2
  [[ -n $CI_PRODUCT ]] || { echo 'Product is required' >&2; exit 2; }
  configure_ci_scope "$CI_PRODUCT"
else
  echo 'Usage: ci-full-local.sh [--product landing|cash|order|booking|kos|laundry|absen]' >&2
  exit 2
fi

preflight() {
  local worktree_status
  for command in git node npm python3 docker make curl flock; do
    command -v "$command" >/dev/null || { echo "Missing command: $command"; return 1; }
  done
  [[ $(node -p 'process.versions.node.split(".")[0]') == 24 ]] || { echo 'Node 24 required'; return 1; }
  docker info >/dev/null || return 1
  docker compose version || return 1
  worktree_status=$(git status --porcelain --untracked-files=normal) || return 1
  [[ -z $worktree_status ]] || {
    echo 'A clean committed checkout is required to verify the exact revision.'; return 1;
  }
  # Fixed project names may have retained CI volumes, but no live resources.
  local project kind existing
  for project in cash-dev order-dev shared-dev; do
    for kind in container network; do
      case "$kind" in
        container) existing=$(docker ps -aq --filter "label=com.docker.compose.project=$project") || return 1 ;;
        *) existing=$(docker "$kind" ls -q --filter "label=com.docker.compose.project=$project") || return 1 ;;
      esac
      [[ -z $existing ]] || { echo "Existing $project $kind resources; use a disposable Docker host."; return 1; }
    done
    ci_check_retained_volumes "$project" || return 1
  done
  for project in cash-dev-postgres cash-dev-minio cash-dev-storage-init cash-dev-frontend \
    order-dev-postgres order-dev-postgres-init order-dev-minio order-dev-storage-init \
    order-dev-migrate order-dev-frontend shared-dev-scanner; do
    if docker container inspect "$project" >/dev/null 2>&1; then
      echo "Existing container $project"; return 1
    fi
  done
  for project in cash-dev_private cash-dev_front order-dev_private order-dev_front \
    shared-dev_scanner shared-dev_scanner_updates; do
    if docker network inspect "$project" >/dev/null 2>&1; then
      echo "Existing network $project"; return 1
    fi
  done
  for project in cash-dev_postgres_data cash-dev_minio_data order-dev_postgres_data \
    order-dev_minio_data shared-dev_scanner_signatures \
    "$MUMIX_CI_CASH_POSTGRES_VOLUME" "$MUMIX_CI_CASH_MINIO_VOLUME" \
    "$MUMIX_CI_ORDER_POSTGRES_VOLUME" "$MUMIX_CI_ORDER_MINIO_VOLUME" "$MUMIX_CI_SCANNER_VOLUME"; do
    if docker volume inspect "$project" >/dev/null 2>&1; then
      echo "Existing volume $project"; return 1
    fi
  done
}

install_dependencies() {
  local product
  for product in "${products[@]}"; do
    (cd "apps/$product" && npm ci --no-audit --no-fund)
  done
  if ci_includes_product landing; then npm ci --prefix apps/landing/tooling --no-audit --no-fund; fi
  if ci_includes_product cash; then
    npm ci --prefix apps/cash/infra/operator --no-audit --no-fund
  else
    (cd apps/cash && npm ci --no-audit --no-fund)
  fi
  (cd apps/cash && npx --no-install playwright install chromium)
}

static_checks() {
  local product
  git diff --check
  python3 -B design-system/sync-brand.py --check
  python3 -B packages/shared-platform/sync.py --check
  python3 -B packages/shared-smtp/sync.py --check
  for product in "${products[@]}"; do
    echo "=== $product lint and typecheck ==="
    (cd "apps/$product" && npm run lint && npm run typecheck)
  done
}

unit_checks() {
  local product script coverage test_file
  if ci_includes_product landing; then (cd apps/landing && npm run build); fi
  for product in "${products[@]}"; do
    script=test
    case "$product" in cash|order) script=test:unit ;; esac
    coverage="$CI_LOG_DIR/coverage/$product"
    mkdir -p "$coverage"
    echo "=== $product unit tests ==="
    (cd "apps/$product" && NODE_V8_COVERAGE="$coverage" npm run "$script")
    compgen -G "$coverage/coverage-*.json" >/dev/null
  done
  mkdir -p "$CI_LOG_DIR/coverage/shared"
  NODE_V8_COVERAGE="$CI_LOG_DIR/coverage/shared" node --test \
    packages/shared-platform/security.test.mjs packages/shared-smtp/index.test.mjs
  for test_file in infra/deploy/test-*.py; do
    python3 -B "$test_file"
  done
  if ci_includes_product cash; then (cd apps/cash && python3 -B -m unittest discover -s tests/ops); fi
  python3 -B infra/verify/test-ci-scope.py
}

landing_checks() {
  local image="mumix-ci-landing:$CI_RUN_ID"
  local name="mumix-ci-landing-$CI_RUN_ID"
  local port attempt
  (cd apps/landing && npm run build && npm audit --audit-level=high &&
    npm audit --prefix tooling --audit-level=high &&
    docker compose -f docker-compose.yml config --quiet &&
    docker build --label "mumix.ci.run=$CI_RUN_ID" -t "$image" .)
  bash infra/verify/scan-source.sh landing
  docker run -d --name "$name" --label "mumix.ci.run=$CI_RUN_ID" \
    -p 127.0.0.1::8080 "$image" >/dev/null
  port=$(docker port "$name" 8080/tcp)
  [[ $port =~ ^127\.0\.0\.1:([0-9]+)$ ]] || { echo 'Invalid Landing port'; return 1; }
  for attempt in {1..30}; do
    if curl --fail --silent --output /dev/null "http://$port/healthz"; then break; fi
    sleep 1
  done
  curl --fail --silent --output /dev/null "http://$port/healthz"
  LANDING_TEST_ORIGIN="http://$port" node infra/verify/landing-smoke.cjs
  bash infra/verify/scan-images.sh "$image"
}

cash_checks() {
  cd apps/cash
  make 'COMPOSE=COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml -f infra/compose.ci.yml' test
  make security
  bash ../../infra/verify/scan-source.sh cash
}

product_checks() {
  local product=$1
  MUMIX_UBUNTU_CI=1 bash "apps/$product/infra/verify-release.sh"
}

shared_security() {
  bash infra/verify/scan-source.sh shared
  archive=$(mktemp -d)
  trap 'rm -rf -- "$archive"' EXIT
  git archive HEAD | tar -x -C "$archive"
  docker run --rm -v "$archive:/src:ro" \
    docker.io/zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f \
    dir /src --redact --no-banner
}

if [[ ${1:-} == --stage ]]; then
  cd "$CI_WORKTREE"
  case "${2:-}" in
    install) install_dependencies ;;
    static) static_checks ;;
    unit) unit_checks ;;
    landing) landing_checks ;;
    cash) cash_checks ;;
    order|booking|kos|laundry|absen) product_checks "$2" ;;
    shared-security) shared_security ;;
    *) exit 2 ;;
  esac
  exit
fi

cd "$root"
umask 077
mkdir -p .local/ci-full-local
CI_LOG_DIR=$(mktemp -d "$root/.local/ci-full-local/run.XXXXXXXX")
: >"$CI_LOG_DIR/cleanup.log"
CI_RUN_ID=${CI_LOG_DIR##*run.}
CI_WORKTREE="$CI_LOG_DIR/worktree"
MUMIX_CI_VOLUME_ID=$(node -p 'require("node:crypto").randomBytes(12).toString("hex")')
MUMIX_CI_CASH_POSTGRES_VOLUME="mumix-ci-$MUMIX_CI_VOLUME_ID-cash-postgres"
MUMIX_CI_CASH_MINIO_VOLUME="mumix-ci-$MUMIX_CI_VOLUME_ID-cash-minio"
MUMIX_CI_ORDER_POSTGRES_VOLUME="mumix-ci-$MUMIX_CI_VOLUME_ID-order-postgres"
MUMIX_CI_ORDER_MINIO_VOLUME="mumix-ci-$MUMIX_CI_VOLUME_ID-order-minio"
MUMIX_CI_SCANNER_VOLUME="mumix-ci-$MUMIX_CI_VOLUME_ID-scanner"
export CI_LOG_DIR CI_RUN_ID CI_WORKTREE MUMIX_CI_VOLUME_ID
export MUMIX_CI_CASH_POSTGRES_VOLUME MUMIX_CI_CASH_MINIO_VOLUME
export MUMIX_CI_ORDER_POSTGRES_VOLUME MUMIX_CI_ORDER_MINIO_VOLUME MUMIX_CI_SCANNER_VOLUME
export NEXT_TELEMETRY_DISABLED=1 ASTRO_TELEMETRY_DISABLED=1
declare -A status duration
for stage in "${stages[@]}"; do status[$stage]=NOT_RUN; duration[$stage]=0; done
worktree_created=0
cash_started=0
scanner_possible=0
landing_possible=0
current=preflight
started=$SECONDS

finish() {
  local rc=$? cleanup=0 stage name label product artifact
  trap - EXIT INT TERM
  if [[ ${status[$current]} == RUNNING ]]; then
    status[$current]=FAIL
    duration[$current]=$((SECONDS-started))
  fi
  if (( landing_possible )); then
    name="mumix-ci-landing-$CI_RUN_ID"
    if docker container inspect "$name" >/dev/null 2>&1; then
      label=$(docker inspect --format '{{index .Config.Labels "mumix.ci.run"}}' "$name") || cleanup=1
      if [[ ${label:-} == "$CI_RUN_ID" ]]; then docker rm -f "$name" >/dev/null || cleanup=1
      else echo "Refusing to remove unowned container $name" >&2; cleanup=1; fi
    fi
  fi
  if (( cash_started )) && [[ -f $CI_WORKTREE/apps/cash/.local/stack.env ]]; then
    (cd "$CI_WORKTREE/apps/cash" && COMPOSE_PROJECT_NAME=cash-dev docker compose \
      -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml -f infra/compose.ci.yml \
      down --remove-orphans) >>"$CI_LOG_DIR/cleanup.log" 2>&1 || cleanup=1
  fi
  if (( scanner_possible )); then
    (cd "$CI_WORKTREE" && bash infra/scanner/manage.sh cleanup-ci-dev) \
      >>"$CI_LOG_DIR/cleanup.log" 2>&1 || cleanup=1
  fi
  if (( worktree_created )); then
    for product in "${products[@]}"; do
      for artifact in test-results playwright-report; do
        if [[ -d $CI_WORKTREE/apps/$product/$artifact ]]; then
          mkdir -p "$CI_LOG_DIR/artifacts/$product" || cleanup=1
          cp -a "$CI_WORKTREE/apps/$product/$artifact" "$CI_LOG_DIR/artifacts/$product/" || cleanup=1
        fi
      done
    done
    if [[ -d $CI_WORKTREE/apps/cash/.local/security ]]; then
      mkdir -p "$CI_LOG_DIR/artifacts/cash" || cleanup=1
      cp -a "$CI_WORKTREE/apps/cash/.local/security" "$CI_LOG_DIR/artifacts/cash/" || cleanup=1
    fi
    git worktree remove --force "$CI_WORKTREE" >>"$CI_LOG_DIR/cleanup.log" 2>&1 || cleanup=1
  fi
  printf '\n%-18s %-8s %-9s %s\n' STAGE STATUS SECONDS LOG
  for stage in "${stages[@]}"; do
    log="$CI_LOG_DIR/$stage.log"
    [[ -f $log ]] || log=-
    printf '%-18s %-8s %-9s %s\n' "$stage" "${status[$stage]}" "${duration[$stage]}" "$log"
  done
  if (( cleanup )); then echo "Cleanup: FAIL ($CI_LOG_DIR/cleanup.log)" >&2; rc=1
  else echo "Cleanup: PASS ($CI_LOG_DIR/cleanup.log)"; fi
  echo "Artifacts: $CI_LOG_DIR"
  echo "CI volume ID (retained): $MUMIX_CI_VOLUME_ID"
  exit "$rc"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
exec 9>"${TMPDIR:-/tmp}/mumix-ci-full-local.lock"
flock -n 9 || { echo 'Another full local gate is running' >&2; exit 1; }
status[preflight]=RUNNING
if preflight >"$CI_LOG_DIR/preflight.log" 2>&1; then
  status[preflight]=PASS
else
  status[preflight]=FAIL
  duration[preflight]=$((SECONDS-started))
  exit 1
fi
duration[preflight]=$((SECONDS-started))
# Docker COPY preserves source modes; non-root image users must be able to read
# tracked files. The enclosing run directory remains private (mode 0700).
(umask 022; git worktree add --detach "$CI_WORKTREE" HEAD) >"$CI_LOG_DIR/worktree.log" 2>&1
worktree_created=1
for current in "${stages[@]:1}"; do
  started=$SECONDS
  status[$current]=RUNNING
  case "$current" in
    landing) landing_possible=1 ;;
    cash) cash_started=1; scanner_possible=1 ;;
    order|booking|kos|laundry|absen) scanner_possible=1 ;;
  esac
  stage_env=("PATH=$PATH" "HOME=$HOME" "CI_LOG_DIR=$CI_LOG_DIR" "CI_RUN_ID=$CI_RUN_ID" "CI_PRODUCT=$CI_PRODUCT"
    "CI_WORKTREE=$CI_WORKTREE" "NEXT_TELEMETRY_DISABLED=1" "ASTRO_TELEMETRY_DISABLED=1"
    "MUMIX_CI_VOLUME_ID=$MUMIX_CI_VOLUME_ID" "MUMIX_CI_CASH_POSTGRES_VOLUME=$MUMIX_CI_CASH_POSTGRES_VOLUME"
    "MUMIX_CI_CASH_MINIO_VOLUME=$MUMIX_CI_CASH_MINIO_VOLUME" "MUMIX_CI_ORDER_POSTGRES_VOLUME=$MUMIX_CI_ORDER_POSTGRES_VOLUME"
    "MUMIX_CI_ORDER_MINIO_VOLUME=$MUMIX_CI_ORDER_MINIO_VOLUME" "MUMIX_CI_SCANNER_VOLUME=$MUMIX_CI_SCANNER_VOLUME")
  [[ ! -v DOCKER_HOST ]] || stage_env+=("DOCKER_HOST=$DOCKER_HOST")
  [[ ! -v DOCKER_CONTEXT ]] || stage_env+=("DOCKER_CONTEXT=$DOCKER_CONTEXT")
  [[ ! -v DOCKER_CONFIG ]] || stage_env+=("DOCKER_CONFIG=$DOCKER_CONFIG")
  [[ ! -v XDG_RUNTIME_DIR ]] || stage_env+=("XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR")
  [[ ! -v GIT_EXEC_PATH ]] || stage_env+=("GIT_EXEC_PATH=$GIT_EXEC_PATH")
  [[ ! -v GIT_TEMPLATE_DIR ]] || stage_env+=("GIT_TEMPLATE_DIR=$GIT_TEMPLATE_DIR")
  [[ ! -v LD_LIBRARY_PATH ]] || stage_env+=("LD_LIBRARY_PATH=$LD_LIBRARY_PATH")
  [[ ! -v PYTHONHOME ]] || stage_env+=("PYTHONHOME=$PYTHONHOME")
  [[ ! -v TMPDIR ]] || stage_env+=("TMPDIR=$TMPDIR")
  [[ ! -v CHROMIUM_PATH ]] || stage_env+=("CHROMIUM_PATH=$CHROMIUM_PATH")
  [[ ! -v FONTCONFIG_FILE ]] || stage_env+=("FONTCONFIG_FILE=$FONTCONFIG_FILE")
  [[ ! -v FONTCONFIG_PATH ]] || stage_env+=("FONTCONFIG_PATH=$FONTCONFIG_PATH")
  [[ ! -v HTTP_PROXY ]] || stage_env+=("HTTP_PROXY=$HTTP_PROXY")
  [[ ! -v HTTPS_PROXY ]] || stage_env+=("HTTPS_PROXY=$HTTPS_PROXY")
  [[ ! -v NO_PROXY ]] || stage_env+=("NO_PROXY=$NO_PROXY")
  if env -i "${stage_env[@]}" bash "$CI_WORKTREE/infra/verify/ci-full-local.sh" --stage "$current" >"$CI_LOG_DIR/$current.log" 2>&1; then
    status[$current]=PASS
  else
    status[$current]=FAIL
    duration[$current]=$((SECONDS-started))
    exit 1
  fi
  duration[$current]=$((SECONDS-started))
done
