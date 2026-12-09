#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || {
  echo 'Cash runtime verification requires a disposable GitHub-hosted runner.' >&2; exit 2;
}
[[ -f .local/stack.env && ! -L .local/stack.env ]]
revision=$(git rev-parse HEAD)
export APP_IMAGE="cash-frontend:$revision" OPERATOR_IMAGE="cash-operator:$revision"
export COMPOSE_PROJECT_NAME=cash-dev APP_PORT=3000 APP_CPUS=1 APP_MEMORY=1g DB_CPUS=1 DB_MEMORY=1g STORAGE_CPUS=1 STORAGE_MEMORY=1g
dc() {
  docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml -f docker-compose.runtime.yml "$@"
}
case "${1:-verify}" in
  cleanup)
    dc --profile operator down --volumes --remove-orphans
    exit
    ;;
  verify) ;;
  *) exit 2 ;;
esac
dc --profile operator config --quiet
# Never print a resolved Compose model (it contains credentials).
dc --profile operator run --rm -T --no-deps --pull never migrate cat infra/migrations.sha256 | diff - infra/migrations.sha256
dc --profile operator run --rm -T --no-deps --pull never migrate node_modules/.bin/prisma migrate status
dc --profile operator run --rm -T --no-deps --pull never migrate
dc up -d --no-deps --no-build --wait --wait-timeout 180 frontend || {
  dc ps --all
  dc logs --no-color --tail=80 frontend
  exit 1
}
cid=$(dc ps -q frontend)
test -n "$cid"
test "$(docker inspect --format '{{.Image}}' "$cid")" = "$(docker image inspect --format '{{.Id}}' "$APP_IMAGE")"
test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}} {{.Config.User}}' "$cid")" = 'true 65532:65532'
curl --fail --silent --show-error --max-time 15 http://127.0.0.1:3000/api/health/live
curl --fail --silent --show-error --max-time 15 http://127.0.0.1:3000/api/health/ready
curl --fail --silent --show-error --max-time 45 http://127.0.0.1:3000/ | python3 -B ../../infra/http/assert-page.py footer
curl --fail --silent --show-error --max-time 45 http://127.0.0.1:3000/login | python3 -B ../../infra/http/assert-page.py login
dc stop frontend
