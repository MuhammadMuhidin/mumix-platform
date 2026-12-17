#!/usr/bin/env bash
# Full CI product phases, invoked by the common parallel coordinator.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../../apps/cash"
source ../../infra/runner/ci-environment.sh
ci_disposable
export NEXT_TELEMETRY_DISABLED=1 CI_RUN_E2E=true
case "${1:-}" in
  setup)
# 01 · Setup — Preflight
printf '%s\n' '=== Setup — Preflight ==='
(
test "$(node --version)" = v24.24.0
docker info >/dev/null
docker compose version
)

# 01 · Setup — Install locked dependencies
printf '%s\n' '=== Setup — Install locked dependencies ==='
(
npm ci
)
    ;;
  lint)
# 02 · Lint
printf '%s\n' '=== Lint ==='
(
npm run lint
)
    ;;
  typecheck)
# 03 · Typecheck
printf '%s\n' '=== Typecheck ==='
(
npm run typecheck
)
    ;;
  unit)
# 04 · Unit test
printf '%s\n' '=== Unit test ==='
(
make test-unit
)
    ;;
  build)
# 05 · Production build
printf '%s\n' '=== Production build ==='
(
failed=0
npm run build || failed=1
MUMIX_CI_REBUILD=1 make build || failed=1
exit "$failed"
)
    ;;
  integration)
# 06 · Prepare database and services
printf '%s\n' '=== Prepare database and services ==='
(
make migrate
COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml exec -T postgres psql -XAt -U postgres -d cash -c 'SHOW server_version_num' | grep -Ex '170012'
COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml exec -T minio mc --version
sh infra/local.sh runtime node --input-type=module <<'JS'
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
function ping() {
  return new Promise((resolve) => {
    const socket = createConnection({host: process.env.CLAMAV_HOST, port: Number(process.env.CLAMAV_PORT)});
    let reply = '';
    const timer = setTimeout(() => socket.destroy(), 3000);
    socket.once('connect', () => socket.write('zPING\0'));
    socket.on('data', part => {
      reply += part.toString('ascii');
      if (reply.includes('\0') || reply.length > 8) socket.destroy();
    });
    socket.on('error', () => socket.destroy());
    socket.once('close', () => { clearTimeout(timer); resolve(reply === 'PONG\0'); });
  });
}
const deadline = Date.now() + 420000;
while (!(await ping())) {
  if (Date.now() >= deadline) throw Error('ClamAV readiness timeout');
  await delay(2000);
}
console.log('ClamAV ready');
JS
sh infra/local.sh runtime node ../../infra/scanner/probe.mjs
)

# 06 · Verifikasi bootstrap pada database kosong
printf '%s\n' '=== Verifikasi bootstrap pada database kosong ==='
(
TEST_FIXTURES=synthetic-local sh infra/local.sh operator node scripts/verify-bootstrap.mjs
bash infra/verify-runtime.sh
)

# 06 · Integration and security regression tests
printf '%s\n' '=== Integration and security regression tests ==='
(
make test-integration
)

    ;;
  e2e)
# Browser regression against the local built application
npx playwright install chromium
make test-e2e
    ;;
  security)
# 07 · Security gate (source, dependencies, secrets and images)
printf '%s\n' '=== Security gate (source, dependencies, secrets and images) ==='
(
if [[ ! -f .local/stack.env ]]; then node scripts/dev-env.mjs; fi
failed=0
bash ../../.github/scripts/scan-source.sh cash || failed=1
bash infra/security.sh || failed=1
exit "$failed"
)
    ;;
  cleanup)
# 08 · Cleanup isolated test resources
printf '%s\n' '=== Cleanup isolated test resources ==='
(
failed=0
if [[ -f .local/stack.env ]]; then
  bash infra/verify-runtime.sh cleanup || failed=1
fi
exit "$failed"
)
    ;;
  *) exit 2 ;;
esac
