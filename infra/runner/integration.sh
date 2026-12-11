#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
[[ "${CI:-}" == true && "${RUNNER_ENVIRONMENT:-}" == self-hosted ]]
export PGPASSWORD=mumix-ci-disposable-fixture
psql_admin(){ psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres "$@"; }
[[ "$(psql_admin -d postgres -Atc 'SHOW cluster_name')" == mumix-ci-disposable ]]
new_db(){ psql_admin -d postgres -c "CREATE DATABASE $1"; }
password(){ node -p 'require("node:crypto").randomBytes(32).toString("hex")'; }
case "${1:-}" in
  cleanup-wedding|cleanup-order|cleanup-booking|cleanup-cash)
    # Only these named test DBs, after the loopback cluster guard above.
    case "$1" in
      cleanup-wedding) db=wedding_ci_auth ;;
      cleanup-order) db=order_test ;;
      cleanup-booking) db=booking_test_mumix_ci ;;
      cleanup-cash) db=cash ;;
    esac
    psql_admin -d postgres -c "DROP DATABASE IF EXISTS $db WITH (FORCE)"
    ;;
  order)
    cd apps/order
    MUMIX_CI_LOOPBACK_FIXTURE=1 MUMIX_CI_FIXTURE_PASSWORD="$PGPASSWORD" bash tests/integration/run.sh
    ;;
  booking)
    cd apps/booking
    db=booking_test_mumix_ci
    new_db "$db"
    export MIGRATOR_PASSWORD="$(password)" RUNTIME_PASSWORD="$(password)"
    # Use the existing role/grant contract, not superuser for runtime tests.
    POSTGRES_DB="$db" POSTGRES_USER=postgres PGHOST=127.0.0.1 sh infra/init-db.sh
    MIGRATION_DATABASE_URL="postgresql://booking_migrator:$MIGRATOR_PASSWORD@127.0.0.1:5432/$db" npm run db:migrate
    MIGRATION_DATABASE_URL="postgresql://booking_migrator:$MIGRATOR_PASSWORD@127.0.0.1:5432/$db" npm run db:migrate
    BOOKING_TEST_ONLY=1 BOOKING_TEST_DATABASE_URL="postgresql://booking_runtime:$RUNTIME_PASSWORD@127.0.0.1:5432/$db" npm run test:integration
    ;;
  wedding-auth)
    cd apps/wedding/services/auth-service
    db=wedding_ci_auth
    owner_password="$(password)"
    runtime_password="$(password)"
    psql_admin -d postgres -v owner_password="$owner_password" -v runtime_password="$runtime_password" <<'SQL'
CREATE ROLE wedding_ci_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'owner_password';
CREATE ROLE auth_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'runtime_password';
CREATE DATABASE wedding_ci_auth OWNER wedding_ci_owner;
REVOKE CONNECT ON DATABASE wedding_ci_auth FROM PUBLIC;
GRANT CONNECT ON DATABASE wedding_ci_auth TO wedding_ci_owner,auth_runtime;
SQL
    DATABASE_URL="postgresql://wedding_ci_owner:$owner_password@127.0.0.1:5432/$db" pnpm exec prisma migrate deploy
    PGPASSWORD="$owner_password" psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U wedding_ci_owner -d "$db" <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO auth_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO auth_runtime;
REVOKE ALL ON TABLE public._prisma_migrations FROM auth_runtime;
SQL
    TEST_DATABASE_URL="postgresql://auth_runtime:$runtime_password@127.0.0.1:5432/$db" TEST_REDIS_URL=redis://127.0.0.1:6379 pnpm run test .integration.test.ts
    ;;
  cash)
    cd apps/cash
    new_db cash
    export MIGRATOR_PASSWORD="$(password)" CONTROL_PASSWORD="$(password)" TENANT_PASSWORD="$(password)" PUBLIC_PASSWORD="$(password)"
    POSTGRES_DB=cash POSTGRES_USER=postgres PGHOST=127.0.0.1 sh infra/init-db.sh
    export MIGRATION_DATABASE_URL="postgresql://cash_migrator:$MIGRATOR_PASSWORD@127.0.0.1:5432/cash"
    export CONTROL_DATABASE_URL="postgresql://cash_control:$CONTROL_PASSWORD@127.0.0.1:5432/cash"
    export TENANT_DATABASE_URL="postgresql://cash_tenant:$TENANT_PASSWORD@127.0.0.1:5432/cash"
    export PUBLIC_DATABASE_URL="postgresql://cash_public:$PUBLIC_PASSWORD@127.0.0.1:5432/cash"
    export TEST_DATABASE_URL="$MIGRATION_DATABASE_URL" TEST_FIXTURES=synthetic-local
    # Required config fields; no service listens at this endpoint. Only DB-only suites run.
    export APP_ORIGIN=http://127.0.0.1:3000 RATE_KEY="$(password)" STORAGE_ENDPOINT=http://127.0.0.1:59000 STORAGE_BUCKET=cash-private STORAGE_ACCESS_KEY=fixture-ci STORAGE_SECRET_KEY="$(password)"
    export SMTP_OUTBOX_KEY="$(password)"
    npm run db:migrate
    node --import tsx --test --test-concurrency=1 tests/integration/admin-read-model.test.ts tests/integration/customer-experience.test.ts tests/integration/finance.test.ts tests/integration/functional-parity.test.ts tests/integration/lifecycle.test.ts tests/integration/payments.test.ts tests/integration/reporting.test.ts
    echo '=== Cash: database security contracts ==='
    npm run test:security
    echo '::notice::Cash finance-storage, functional-parity-storage, proofs and storage suites require MinIO/ClamAV and are not run by lightweight CI.'
    ;;
  *) exit 2 ;;
esac
