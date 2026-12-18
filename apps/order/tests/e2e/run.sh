#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

# The wrapper only addresses order-dev; release verification creates and cleans
# that disposable stack. Never substitute production credentials.
if [[ -n ${COMPOSE_PROJECT_NAME:-} && ${COMPOSE_PROJECT_NAME} != order-dev ]]; then
  echo 'E2E requires the isolated order-dev project.' >&2
  exit 2
fi
unset E2E_ADMIN_USERNAME E2E_ADMIN_PASSWORD
export E2E_ADMIN_USERNAME
export E2E_ADMIN_PASSWORD
E2E_ADMIN_USERNAME="e2e-admin-$(node -e 'console.log(require("node:crypto").randomBytes(6).toString("hex"))')"
E2E_ADMIN_PASSWORD="$(node -e 'console.log(require("node:crypto").randomBytes(24).toString("hex"))')"
admin_args=()
if [[ -n ${ORDER_TEST_ADMIN_FILE:-} ]]; then
  [[ -f $ORDER_TEST_ADMIN_FILE && ! -L $ORDER_TEST_ADMIN_FILE ]]
  E2E_ADMIN_USERNAME=$(cat "$ORDER_TEST_ADMIN_FILE")
  [[ $E2E_ADMIN_USERNAME =~ ^ci-admin-[0-9a-f]{12}$ ]] || exit 2
  admin_args=(reset-password)
fi
printf '%s' "$E2E_ADMIN_PASSWORD" |
  bash infra/local.sh --profile provision run --rm -T migrate scripts/admin.mjs "$E2E_ADMIN_USERNAME" "${admin_args[@]}"
ORDER_TEST_SMTP_OUTBOX_KEY=$(sed -n 's/^SMTP_OUTBOX_KEY=//p' .local/.env.smtp.order)
[[ $ORDER_TEST_SMTP_OUTBOX_KEY =~ ^[a-f0-9]{64}$ ]]
export ORDER_TEST_SMTP_OUTBOX_KEY

lifecycle=tests/e2e/order-lifecycle-contract.spec.ts
other_specs=()
for spec in tests/e2e/*.spec.ts; do
  if [[ $spec != "$lifecycle" ]]; then other_specs+=("$spec"); fi
done
# Both suites exercise setup, invalid passwords and token replay. Isolate their
# IP budgets using the same audited bootstrap state and unchanged rate limits.
bash infra/local.sh stop frontend
trap 'bash infra/local.sh up -d --no-build --no-deps --wait frontend' EXIT
bash infra/local.sh exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
CREATE DATABASE order_lifecycle TEMPLATE "order";
REVOKE ALL ON DATABASE order_lifecycle FROM PUBLIC;
GRANT CONNECT ON DATABASE order_lifecycle TO order_migrator,order_control,order_tenant;
SQL
bash infra/local.sh up -d --no-build --no-deps --wait frontend
export ORDER_TEST_DATABASE=order
failed=0
npm run test:e2e -- --forbid-only --output test-results/admin-and-ui "${other_specs[@]}" || failed=1

# The schema permits one platform admin. Give the independent lifecycle suite a
# fresh login identity on the disposable stack without changing rate limits.
export E2E_LIFECYCLE_ADMIN_USERNAME="e2e-cycle-$(node -e 'console.log(require("node:crypto").randomBytes(6).toString("hex"))')"
export E2E_LIFECYCLE_ADMIN_PASSWORD="$E2E_ADMIN_PASSWORD"
moved=$(bash infra/local.sh exec -T postgres psql -qXAt -v ON_ERROR_STOP=1 -U postgres -d order_lifecycle \
  -v "previous=$E2E_ADMIN_USERNAME" -v "next=$E2E_LIFECYCLE_ADMIN_USERNAME" <<'SQL'
UPDATE accounts SET username = :'next'
WHERE role = 'ADMIN' AND username = :'previous'
RETURNING username;
SQL
)
[[ $moved == "$E2E_LIFECYCLE_ADMIN_USERNAME" ]]
bash infra/local.sh -f tests/e2e/lifecycle.compose.yml up -d --no-build --no-deps --wait frontend
export ORDER_TEST_DATABASE=order_lifecycle
npm run test:e2e -- --forbid-only --output test-results/lifecycle "$lifecycle" || failed=1
bash infra/local.sh up -d --no-build --no-deps --wait frontend
trap - EXIT
exit "$failed"
