#!/usr/bin/env bash
# Only on the disposable CI runner; never connect to a deployed database.
set -euo pipefail
cd "$(dirname "$0")/../../apps/wedding"
[[ ${GITHUB_ACTIONS:-} == true ]] || { echo 'Disposable GitHub Actions runner required' >&2; exit 2; }
suffix=$(python3 -c 'import secrets; print(secrets.token_hex(6))')
pg="wedding-ci-auth-pg-$suffix"
cleanup(){ docker rm -fv "$pg" >/dev/null 2>&1 || true; }
trap cleanup EXIT
password=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
echo "::add-mask::$password"
docker run -d --name "$pg" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=auth_ci postgres:16.16-alpine3.24@sha256:6d14bd89e560af73e76c1ce98b4f1a655b54df8799135d84e857d2b5e9607da8
for ((i=0;i<60;i++)); do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d auth_ci >/dev/null; then
    break
  fi
  sleep 2
done
(( i < 60 )) || { echo 'Auth integration services not ready' >&2; exit 1; }
pg_port=$(docker port "$pg" 5432/tcp)
export DATABASE_URL="postgresql://postgres:$password@$pg_port/auth_ci"
export TEST_DATABASE_URL="$DATABASE_URL"
pnpm --dir services/auth-service exec prisma migrate deploy
pnpm --dir services/auth-service test auth.integration.test.ts
