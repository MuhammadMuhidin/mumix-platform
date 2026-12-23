#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
[[ "${CI:-}" == true && "${RUNNER_ENVIRONMENT:-}" == self-hosted ]]
export PGPASSWORD=mumix-ci-disposable-fixture
product="${1#cleanup-}"
case "$product" in order|booking|cash|kos|laundry|absen) ;; *) exit 2 ;; esac
cluster=mumix-ci-disposable
export PGPORT=5432
if [[ ${MUMIX_UBUNTU_CI:-} == 1 ]]; then
  source infra/runner/ci-environment.sh
  ci_disposable
  case "$product" in order) PGPORT=55441 ;; booking) PGPORT=55442 ;; cash) PGPORT=55443 ;; kos) PGPORT=55444 ;; laundry) PGPORT=55445 ;; absen) PGPORT=55446 ;; esac
  cluster="$cluster-$product"
fi
export MUMIX_CI_FIXTURE_CLUSTER="$cluster"
psql_admin(){ psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres "$@"; }
[[ "$(psql_admin -d postgres -Atc 'SHOW cluster_name')" == "$cluster" ]]
new_db(){ psql_admin -d postgres -c "CREATE DATABASE $1"; }
password(){ node -p 'require("node:crypto").randomBytes(32).toString("hex")'; }
case "${1:-}" in
  cleanup-order|cleanup-booking|cleanup-cash|cleanup-kos|cleanup-laundry|cleanup-absen)
    # Only these named test DBs, after the loopback cluster guard above.
    case "$1" in
      cleanup-order) db=order_test ;;
      cleanup-booking) db=booking_test_mumix_ci ;;
      cleanup-cash) db=cash ;;
      cleanup-kos|cleanup-laundry|cleanup-absen) db="${product}_test_000000000001" ;;
    esac
    psql_admin -d postgres -c "DROP DATABASE IF EXISTS $db WITH (FORCE)"
    ;;
  order)
    cd apps/order
    MUMIX_CI_LOOPBACK_FIXTURE=1 MUMIX_CI_FIXTURE_PASSWORD="$PGPASSWORD" bash tests/integration/run.sh
    ;;
  kos|laundry|absen)
    cd "apps/$product"
    db="${product}_test_000000000001"
    new_db "$db"
    export MIGRATOR_PASSWORD="$(password)" CONTROL_PASSWORD="$(password)" TENANT_PASSWORD="$(password)"
    POSTGRES_DB="$db" POSTGRES_USER=postgres PGHOST=127.0.0.1 sh infra/init-db.sh
    export MIGRATION_DATABASE_URL="postgresql://${product}_migrator:$MIGRATOR_PASSWORD@127.0.0.1:$PGPORT/$db"
    export CONTROL_DATABASE_URL="postgresql://${product}_control:$CONTROL_PASSWORD@127.0.0.1:$PGPORT/$db"
    export TENANT_DATABASE_URL="postgresql://${product}_tenant:$TENANT_PASSWORD@127.0.0.1:$PGPORT/$db"
    export PRODUCT_TEST_ONLY=1 PRIVATE_TOKEN_SECRET="$(password)" ATTENDANCE_QR_SECRET="$(password)"
    npm run db:migrate
    npm run db:migrate
    npm run test:integration
    ;;
  booking)
    cd apps/booking
    db=booking_test_mumix_ci
    new_db "$db"
    export MIGRATOR_PASSWORD="$(password)" CONTROL_PASSWORD="$(password)" TENANT_PASSWORD="$(password)" PUBLIC_PASSWORD="$(password)"
    POSTGRES_DB="$db" POSTGRES_USER=postgres PGHOST=127.0.0.1 sh infra/init-db.sh
    export MIGRATION_DATABASE_URL="postgresql://booking_migrator:$MIGRATOR_PASSWORD@127.0.0.1:$PGPORT/$db"
    export CONTROL_DATABASE_URL="postgresql://booking_control:$CONTROL_PASSWORD@127.0.0.1:$PGPORT/$db"
    export TENANT_DATABASE_URL="postgresql://booking_tenant:$TENANT_PASSWORD@127.0.0.1:$PGPORT/$db"
    export PUBLIC_DATABASE_URL="postgresql://booking_public:$PUBLIC_PASSWORD@127.0.0.1:$PGPORT/$db"
    npm run db:migrate
    npm run db:migrate
    node scripts/verify-roles.mjs
    psql_admin -d "$db" <infra/retire-runtime.sql
    BOOKING_TEST_ONLY=1 npm run test:integration
    ;;
  cash)
    cd apps/cash
    new_db cash
    export MIGRATOR_PASSWORD="$(password)" CONTROL_PASSWORD="$(password)" TENANT_PASSWORD="$(password)" PUBLIC_PASSWORD="$(password)"
    POSTGRES_DB=cash POSTGRES_USER=postgres PGHOST=127.0.0.1 sh infra/init-db.sh
    export MIGRATION_DATABASE_URL="postgresql://cash_migrator:$MIGRATOR_PASSWORD@127.0.0.1:$PGPORT/cash"
    export CONTROL_DATABASE_URL="postgresql://cash_control:$CONTROL_PASSWORD@127.0.0.1:$PGPORT/cash"
    export TENANT_DATABASE_URL="postgresql://cash_tenant:$TENANT_PASSWORD@127.0.0.1:$PGPORT/cash"
    export PUBLIC_DATABASE_URL="postgresql://cash_public:$PUBLIC_PASSWORD@127.0.0.1:$PGPORT/cash"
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
