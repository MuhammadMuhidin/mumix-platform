#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${COMPOSE_PROJECT_NAME:-order-dev} != order-dev || -n ${COMPOSE_FILE:-}${COMPOSE_ENV_FILES:-}${COMPOSE_PROFILES:-} ]]; then
  echo 'Wrapper ini hanya untuk project order-dev.' >&2
  exit 2
fi
export COMPOSE_PROJECT_NAME=order-dev
exec docker compose --project-name order-dev --env-file .local/stack.env --file docker-compose.yml "$@"
