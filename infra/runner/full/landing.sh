#!/usr/bin/env bash
# Full CI product phases, invoked by the common parallel coordinator.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../../apps/landing"
source ../../infra/runner/ci-environment.sh
ci_disposable
export NEXT_TELEMETRY_DISABLED=1 CI_RUN_E2E=true
export COMPOSE_FILE=docker-compose.yml:../../infra/runner/full/landing.compose.yml
case "${1:-}" in
  setup)
# 01 · Setup — Preflight
printf '%s\n' '=== Setup — Preflight ==='
(
docker info >/dev/null
docker network create proxy
docker compose config --quiet
)

# 01 · Setup — Install locked dependencies
printf '%s\n' '=== Setup — Install locked dependencies ==='
(
docker build --target dependencies .
)
    ;;
  lint)
# 02 · Lint
printf '%s\n' '=== Lint ==='
(
docker build --target lint .
)
    ;;
  typecheck)
# 03 · Typecheck
printf '%s\n' '=== Typecheck ==='
(
docker build --target typecheck .
)
    ;;
  unit)
# 04 · Unit test
printf '%s\n' '=== Unit test ==='
(
docker build --target unit .
)
    ;;
  build)
# 05 · Production build and built-output tests
printf '%s\n' '=== Production build and built-output tests ==='
(
docker compose build frontend
)
    ;;
  integration)
# 06 · Integration test (HTTP and isolated proxy network)
printf '%s\n' '=== Integration test (HTTP and isolated proxy network) ==='
(
docker compose up -d --wait --wait-timeout 90 --no-build
docker compose exec -T frontend wget -q -O - http://127.0.0.1:8080/ | python3 -B ../../infra/http/assert-page.py footer
docker compose exec -T frontend wget -q -O /dev/null http://127.0.0.1:8080/healthz
docker compose exec -T frontend wget -q -O /dev/null http://127.0.0.1:8080/assets/favicon.svg
docker compose exec -T frontend nginx -t
# Use the same digest-pinned Node base as Landing's build, not a floating probe image.
probe=$(awk '$1=="FROM" && $2 ~ /^node:24-alpine@sha256:/ {print $2}' Dockerfile)
test -n "$probe"
docker run --rm --label org.mumix.ci.product=landing --network proxy "$probe" node -e '
  const url = "http://landing-frontend:8080/missing-page";
  fetch(url, {redirect:"manual", signal:AbortSignal.timeout(10000)}).then(r => {
    if (r.status !== 404 || r.headers.has("location")) {
      throw new Error("Unexpected missing-page response: " + r.status + " " + r.headers.get("location"));
    }
  }).catch(error => { console.error(error); process.exitCode = 1; });
'
)
    ;;
  e2e)
# Playwright desktop/mobile against the actual built Nginx image.
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cp ../../infra/runner/browser/{package.json,package-lock.json,landing.mjs} "$work/"
cd "$work"
npm ci
npm audit --audit-level=high
npx --no-install playwright install chromium
node landing.mjs
    ;;
  security)
# 07 · Dependency audit
npm audit --package-lock-only --audit-level=high
npm audit --prefix tooling --package-lock-only --audit-level=high

# 07 · Source security
printf '%s\n' '=== Source security ==='
(
bash ../../.github/scripts/scan-source.sh landing
)

# 07 · Scan tested runtime image
printf '%s\n' '=== Scan tested runtime image ==='
(
bash ../../.github/scripts/scan-images.sh landing-frontend:local
)
    ;;
  cleanup)
# 08 · Cleanup isolated test resources
printf '%s\n' '=== Cleanup isolated test resources ==='
(
docker compose down --remove-orphans
if docker network inspect proxy >/dev/null 2>&1; then docker network rm proxy; fi
)
    ;;
  diagnostics)
docker compose ps --all
docker compose logs --no-color --tail=100 frontend
cid=$(docker compose ps --all --quiet frontend)
if [[ -n "$cid" ]]; then docker inspect --format '{{json .State}}' "$cid"; fi
    ;;
  *) exit 2 ;;
esac
