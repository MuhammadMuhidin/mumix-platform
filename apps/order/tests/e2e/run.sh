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
printf '%s' "$E2E_ADMIN_PASSWORD" |
  bash infra/local.sh --profile provision run --rm -T migrate scripts/admin.mjs "$E2E_ADMIN_USERNAME"
# The layout/password suite uses six admin logins; lifecycle uses six more.
# Separate disposable identities keep the real 10-login/15-minute rate limit intact.
unset E2E_LIFECYCLE_ADMIN_USERNAME E2E_LIFECYCLE_ADMIN_PASSWORD
export E2E_LIFECYCLE_ADMIN_USERNAME E2E_LIFECYCLE_ADMIN_PASSWORD
E2E_LIFECYCLE_ADMIN_USERNAME="e2e-cycle-$(node -e 'console.log(require("node:crypto").randomBytes(6).toString("hex"))')"
E2E_LIFECYCLE_ADMIN_PASSWORD="$(node -e 'console.log(require("node:crypto").randomBytes(24).toString("hex"))')"
printf '%s' "$E2E_LIFECYCLE_ADMIN_PASSWORD" |
  bash infra/local.sh --profile provision run --rm -T migrate scripts/admin.mjs "$E2E_LIFECYCLE_ADMIN_USERNAME"
ORDER_TEST_SMTP_OUTBOX_KEY=$(sed -n 's/^SMTP_OUTBOX_KEY=//p' .local/.env.smtp.order)
[[ $ORDER_TEST_SMTP_OUTBOX_KEY =~ ^[a-f0-9]{64}$ ]]
export ORDER_TEST_SMTP_OUTBOX_KEY
npm run test:e2e -- --forbid-only
