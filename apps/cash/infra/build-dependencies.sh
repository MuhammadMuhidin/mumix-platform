#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
git diff --quiet HEAD -- infra/postgres.Dockerfile infra/minio.Dockerfile ../../infra/scanner/Dockerfile ../../infra/scanner/.dockerignore infra/*.dockerignore infra/init-db.sh infra/verify-db-auth.sh infra/storage-init.sh || { echo 'Commit dahulu input image dependency.' >&2; exit 1; }
failed=0
for pair in 'postgres mumix-cash-postgres:17.12-alpine-20261209' 'minio mumix-cash-minio:chainguard-20261208' 'scanner mumix-scanner:20261209-shared1'; do
  read -r component image <<< "$pair"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    context=infra; dockerfile="infra/$component.Dockerfile"
    if [[ $component == scanner ]]; then context=../../infra/scanner; dockerfile="$context/Dockerfile"; fi
    if ! docker build --file "$dockerfile" --tag "$image" "$context"; then
      printf 'Cash dependency build failed: %s\n' "$component" >&2
      if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted ]]; then exit 1; fi
      failed=1
    fi
  fi
done
exit "$failed"
