#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${COMPOSE_PROJECT_NAME:-order-dev} != order-dev || -n ${COMPOSE_FILE:-}${COMPOSE_ENV_FILES:-}${COMPOSE_PROFILES:-} ]]; then
  echo 'Wrapper ini hanya untuk project order-dev.' >&2
  exit 2
fi
export COMPOSE_PROJECT_NAME=order-dev SHARED_SCANNER_NETWORK="${SHARED_SCANNER_NETWORK:-shared-dev_scanner}"
export MUMIX_SMTP_DIRECTORY="$PWD/.local"
files=(--file docker-compose.yml)
if [[ -n ${MUMIX_CI_VOLUME_ID:-} ]]; then
  [[ $MUMIX_CI_VOLUME_ID =~ ^[a-f0-9]{24}$ ]] || exit 2
  [[ ${MUMIX_CI_ORDER_POSTGRES_VOLUME:-} == "mumix-ci-$MUMIX_CI_VOLUME_ID-order-postgres" &&
     ${MUMIX_CI_ORDER_MINIO_VOLUME:-} == "mumix-ci-$MUMIX_CI_VOLUME_ID-order-minio" ]] || exit 2
  files+=(--file infra/compose.ci.yml)
fi
if [[ -n ${BUILD_CA:-} ]]; then files+=(--file infra/compose.build-ca.yml); fi
exec docker compose --project-name order-dev --env-file .local/stack.env "${files[@]}" "$@"
