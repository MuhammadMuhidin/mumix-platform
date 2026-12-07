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
  bash infra/local.sh --profile provision run --rm -T migrate node scripts/admin.mjs "$E2E_ADMIN_USERNAME"
npm run test:e2e -- --forbid-only
