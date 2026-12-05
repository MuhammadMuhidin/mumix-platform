#!/usr/bin/env bash
# Only on the disposable CI runner; never connect to a deployed database.
set -euo pipefail
cd "$(dirname "$0")/../../apps/wedding"
[[ ${GITHUB_ACTIONS:-} == true ]] || { echo 'Disposable GitHub Actions runner required' >&2; exit 2; }
suffix=$(python3 -c 'import secrets; print(secrets.token_hex(6))')
pg="wedding-ci-auth-pg-$suffix"
redis="wedding-ci-auth-redis-$suffix"
cleanup(){ docker rm -fv "$pg" "$redis" >/dev/null 2>&1 || true; }
trap cleanup EXIT
password=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
redis_password=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
echo "::add-mask::$password"
echo "::add-mask::$redis_password"
docker run -d --name "$pg" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=auth_ci postgres:16-alpine
docker run -d --name "$redis" -p 127.0.0.1::6379 redis:7-alpine redis-server --requirepass "$redis_password"
for ((i=0;i<60;i++)); do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d auth_ci >/dev/null && docker exec -e REDISCLI_AUTH="$redis_password" "$redis" redis-cli ping | grep -qx PONG; then
    break
  fi
  sleep 2
done
(( i < 60 )) || { echo 'Auth integration services not ready' >&2; exit 1; }
pg_port=$(docker port "$pg" 5432/tcp)
redis_port=$(docker port "$redis" 6379/tcp)
export DATABASE_URL="postgresql://postgres:$password@$pg_port/auth_ci"
export TEST_DATABASE_URL="$DATABASE_URL"
export TEST_REDIS_URL="redis://:$redis_password@$redis_port"
pnpm --dir services/auth-service exec prisma migrate deploy
pnpm --dir services/auth-service test auth.integration.test.ts
