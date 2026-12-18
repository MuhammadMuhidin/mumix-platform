#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
cleanup_fixture(){ :; }
if [[ "${MUMIX_CI_LOOPBACK_FIXTURE:-}" == 1 ]]; then
  [[ "${CI:-}" == true && "${MUMIX_CI_FIXTURE_PASSWORD:-}" == mumix-ci-disposable-fixture ]]
  export PGPASSWORD="$MUMIX_CI_FIXTURE_PASSWORD"
  [[ "$(psql -XAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d postgres -c 'SHOW cluster_name')" == "${MUMIX_CI_FIXTURE_CLUSTER:-mumix-ci-disposable}" ]]
  psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d postgres -c 'CREATE DATABASE order_test'
  psql_test() { psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d order_test "$@"; }
else
  container="order-test-$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
  password="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
  cleanup_fixture(){ docker rm -f "$container" >/dev/null 2>&1 || true; }
  trap cleanup_fixture EXIT
  # Use the immutable PostgreSQL image tested by this revision of Compose.
  postgres_image=$(sed -nE 's/^x-postgres:.*ORDER_POSTGRES_IMAGE:-(cgr\.dev\/chainguard\/postgres@sha256:[0-9a-f]{64})\}".*$/\1/p' docker-compose.yml)
  [[ $postgres_image =~ ^cgr\.dev/chainguard/postgres@sha256:[0-9a-f]{64}$ ]] || {
    echo 'Missing or ambiguous PostgreSQL digest in docker-compose.yml' >&2
    exit 1
  }
  docker run -d --rm --name "$container" -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=order_test "$postgres_image" >/dev/null
  ready=0
  for i in {1..45}; do
    if docker exec "$container" pg_isready -U postgres -d order_test -h 127.0.0.1 >/dev/null 2>&1; then ready=1; break; fi
    sleep 1
  done
  if [[ $ready != 1 ]]; then
    docker logs "$container" >&2
    echo 'Disposable PostgreSQL did not become ready.' >&2
    exit 1
  fi
  psql_test() { docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d order_test "$@"; }
fi
trap cleanup_fixture EXIT
psql_test -c 'CREATE ROLE order_migrator NOLOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE order_control NOLOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE order_tenant NOLOGIN NOSUPERUSER NOBYPASSRLS; ALTER SCHEMA public OWNER TO order_migrator; REVOKE ALL ON SCHEMA public FROM PUBLIC;'
apply_migration() { { printf "SET ROLE order_migrator;\\n"; cat "$1"; } | psql_test; }
# Apply the complete current migration chain before testing application contracts.
# Bash glob ordering is lexical under LC_ALL=C; each migration runs as order_migrator.
export LC_ALL=C
shopt -s nullglob
migrations=(prisma/migrations/*/migration.sql)
if (( ${#migrations[@]} == 0 )); then
  echo 'No database migrations found.' >&2
  exit 1
fi
for migration in "${migrations[@]}"; do
  printf 'Applying %s\n' "$migration"
  apply_migration "$migration"
done
run_contract() {
  printf 'Testing %s\n' "$1"
  { cat tests/integration/contract-fixture.sql; cat "tests/integration/$1"; } | psql_test
}
psql_test < tests/integration/identity-contract.sql
psql_test < tests/integration/runtime-privileges-contract.sql
psql_test < tests/integration/subscription-plan-contract.sql
psql_test < tests/integration/notification-contract.sql
for suite in tenant-isolation-contract.sql payment-finality-contract.sql catalog-history-contract.sql \
    received-payment-contract.sql disabled-cashier-recovery-contract.sql expired-subscription-contract.sql photo-cleanup-contract.sql; do
  run_contract "$suite"
done
psql_test < tests/integration/concurrent-checkout-fixture.sql
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"; cleanup_fixture' EXIT
tenant=10000000-0000-4000-8000-000000000009
for index in 1 2; do
  psql_test -qAt -c "SET ROLE order_tenant; BEGIN; SET LOCAL mumix.tenant_id='$tenant'; SELECT next_order_number('$tenant','2026-12-31'); COMMIT;" > "$tmp/sequence-$index" &
  pids[$index]=$!
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ "$(cat "$tmp"/sequence-* | sort | paste -sd,)" == "1,2" ]]
for index in 1 2; do
  if [[ $index == 1 ]]; then actor=20000000-0000-4000-8000-000000000009; token=b; else actor=20000000-0000-4000-8000-000000000010; token=c; fi
  psql_test -qAt -c "SET ROLE order_tenant; BEGIN; SET LOCAL mumix.tenant_id='$tenant'; SELECT reserve_checkout('$tenant','60000000-0000-4000-8000-000000000009','$actor',repeat('$token',64)); COMMIT;" > "$tmp/lock-$index" &
  pids[$index]=$!
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ "$(cat "$tmp"/lock-* | sort | paste -sd,)" == "f,t" ]]
psql_test < tests/integration/collection-identity-contract.sql
# Both requests carry the same details captured before either request commits.
payment_args=$(psql_test -qAt -c "SELECT format('%L,%L,%L,%L,%L,%L,20000',tenant_id,id,lock_owner,lock_token_hash,collection_key,collection_method_id) FROM orders WHERE tenant_id='$tenant'")

for index in 1 2; do
  psql_test -qAt -c "SET ROLE order_tenant; BEGIN; SET LOCAL mumix.tenant_id='$tenant';
    SELECT confirm_checkout($payment_args); COMMIT;" > "$tmp/paid-$index" &
  pids[$index]=$!
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ "$(cat "$tmp"/paid-* | sort | paste -sd,)" == "t,t" ]]
psql_test < tests/integration/concurrent-payment-contract.sql
