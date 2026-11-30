#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export E2E_ADMIN_USERNAME="e2e-admin-$(node -e 'console.log(require("crypto").randomBytes(6).toString("hex"))')"
export E2E_ADMIN_PASSWORD="$(node -e 'console.log(require("crypto").randomBytes(24).toString("hex"))')"
printf '%s' "$E2E_ADMIN_PASSWORD" | bash infra/local.sh --profile provision run --rm -T migrate node scripts/admin.mjs "$E2E_ADMIN_USERNAME"
npm run test:e2e
