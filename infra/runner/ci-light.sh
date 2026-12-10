#!/usr/bin/env bash
# Source-only gates. Never call product release scripts: they access Docker.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
root=$PWD
[[ "$(node --version)" == v24.22.3 ]]
[[ "$(pnpm --version)" == 11.25.0 ]]
export CI=true NODE_OPTIONS=--max-old-space-size=1536 npm_config_cache=/home/runner/.npm
export NEXT_TELEMETRY_DISABLED=1
# All app checks run sequentially and only on disposable ephemeral checkout.
stage="${1:-}"
product="${2:-}"
case "$stage" in setup|lint|typecheck|unit|integration|security|cleanup) ;; *) exit 2;; esac
case "$product" in landing|wedding|order|booking|cash) ;; *) exit 2;; esac
cd "apps/$product"
if [[ "$product" == wedding ]]; then
  for service in auth-service order-service invitation-service media-service web-frontend; do
    cd "$root/apps/wedding/services/$service"
    case "$stage" in
      setup) pnpm install --frozen-lockfile --ignore-scripts ;;
      lint) pnpm run lint ;;
      typecheck) pnpm run typecheck; pnpm run knip ;;
      unit) pnpm run test --exclude '**/*.integration.test.ts' ;;
      integration)
        case "$service" in order-service|invitation-service|media-service) pnpm run test .integration.test.ts ;; esac ;;
      security) pnpm audit --audit-level high ;;
      cleanup) rm -rf -- node_modules .next ;;
    esac
  done
  if [[ "$stage" == integration ]]; then
    echo '::notice::Wedding integration: PGlite suites only; real auth PostgreSQL/Redis and runtime gates not executed.'
  fi
  exit
fi
case "$stage" in
  setup)
    npm ci --no-audit --no-fund
    if [[ "$product" == landing ]]; then npm ci --prefix tooling --no-audit --no-fund; fi
    ;;
  lint) npm run lint ;;
  typecheck) npm run typecheck ;;
  unit)
    case "$product" in
      landing) node --test tests/copyright-year.test.mjs tests/media.test.mjs tests/navigation.test.mjs tests/scroll-reveal.test.mjs ;;
      order) npm run test:unit; python3 -B infra/test-ops.py ;;
      booking) python3 -B infra/test-ops.py; npm test ;;
      cash) make test-unit ;;
    esac ;;
  integration)
    echo "::notice::$product integration not covered by this source-only gate (needs isolated built/runtime fixtures)."
    ;;
  security)
    npm audit --audit-level=high
    if [[ "$product" == landing ]]; then npm audit --prefix tooling --audit-level=high; fi
    ;;
  cleanup)
    rm -rf -- node_modules .next
    if [[ "$product" == landing ]]; then rm -rf -- tooling/node_modules; fi
    ;;
esac
