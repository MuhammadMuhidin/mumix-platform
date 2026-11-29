#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="order-test-$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
password="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name "$container" -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=order_test postgres:17-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7 >/dev/null
for i in {1..45}; do
  if docker exec "$container" pg_isready -U postgres -d order_test -h 127.0.0.1 >/dev/null 2>&1; then break; fi
  sleep 1
done
psql_test() { docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d order_test "$@"; }
psql_test -c 'CREATE ROLE order_control NOLOGIN; CREATE ROLE order_tenant NOLOGIN;'
psql_test < prisma/migrations/20261130000000_foundation/migration.sql
psql_test < tests/integration/foundation.sql
psql_test < prisma/migrations/20261130000100_checkout/migration.sql
psql_test < tests/integration/checkout.sql
psql_test < prisma/migrations/20261130000200_auth/migration.sql
