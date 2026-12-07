#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="order-test-$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
password="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name "$container" -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=order_test postgres:17-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7 >/dev/null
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
psql_test -c 'CREATE ROLE order_migrator NOLOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE order_control NOLOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE order_tenant NOLOGIN NOSUPERUSER NOBYPASSRLS; ALTER SCHEMA public OWNER TO order_migrator; REVOKE ALL ON SCHEMA public FROM PUBLIC;'
apply_migration() { { printf "SET ROLE order_migrator;\\n"; cat "$1"; } | psql_test; }
apply_migration prisma/migrations/20261130000000_foundation/migration.sql
psql_test < tests/integration/foundation.sql
apply_migration prisma/migrations/20261130000100_checkout/migration.sql
psql_test < tests/integration/checkout.sql
apply_migration prisma/migrations/20261130000200_auth/migration.sql
apply_migration prisma/migrations/20261130000300_operations/migration.sql
apply_migration prisma/migrations/20261130000400_payment_recovery/migration.sql
apply_migration prisma/migrations/20261130000500_release_guards/migration.sql
psql_test < tests/integration/recovery.sql
apply_migration prisma/migrations/20261130000600_business_invariants/migration.sql
psql_test < tests/integration/business-invariants.sql
psql_test < tests/integration/no-payment-expiry.sql
apply_migration prisma/migrations/20261130000700_production_guards/migration.sql
psql_test < tests/integration/recovery-reset.sql
psql_test < tests/integration/production-guards.sql
apply_migration prisma/migrations/20261130000800_collection_attempt/migration.sql
apply_migration prisma/migrations/20261130000900_collection_version/migration.sql
apply_migration prisma/migrations/20261130001000_photo_cleanup/migration.sql
apply_migration prisma/migrations/20261130001100_plan_presentation/migration.sql
psql_test < tests/integration/plan-presentation.sql
apply_migration prisma/migrations/20261201001200_password_lifecycle/migration.sql
psql_test < tests/integration/identity-contract.sql
## All current migration files must be represented in this runner.
# Historical checkpoints intentionally precede subsequent signature changes.
mapfile -t expected_migrations < <(printf '%s\n' prisma/migrations/*/migration.sql | LC_ALL=C sort)
mapfile -t tested_migrations < <(awk '/^apply_migration prisma\// {print $2}' tests/integration/run.sh | LC_ALL=C sort)
if [[ "${expected_migrations[*]}" != "${tested_migrations[*]}" ]]; then
  echo 'Integration runner migration coverage is incomplete.' >&2
  exit 1
fi
psql_test < tests/integration/concurrency.sql
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"; docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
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
psql_test < tests/integration/collection-attempt.sql
# Both requests carry the same details captured before either request commits.
payment_args=$(psql_test -qAt -c "SELECT format('%L,%L,%L,%L,%L,%L,20000',tenant_id,id,lock_owner,lock_token_hash,collection_key,collection_method_id) FROM orders WHERE tenant_id='$tenant'")

for index in 1 2; do
  psql_test -qAt -c "SET ROLE order_tenant; BEGIN; SET LOCAL mumix.tenant_id='$tenant';
    SELECT confirm_checkout($payment_args); COMMIT;" > "$tmp/paid-$index" &
  pids[$index]=$!
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ "$(cat "$tmp"/paid-* | sort | paste -sd,)" == "t,t" ]]
[[ "$(psql_test -qAt -c "SELECT count(*) FROM audit_events WHERE tenant_id='$tenant' AND action='PAYMENT_CONFIRMED'")" == 1 ]]
