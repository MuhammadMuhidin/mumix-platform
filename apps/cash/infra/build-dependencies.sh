#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
git diff --quiet HEAD -- infra/postgres.Dockerfile infra/minio.Dockerfile ../../infra/scanner/Dockerfile ../../infra/scanner/.dockerignore infra/*.dockerignore infra/init-db.sh infra/verify-db-auth.sh infra/storage-init.sh || { echo 'Commit dahulu input image dependency.' >&2; exit 1; }
source ../../infra/runner/ci-environment.sh
failed=0
for pair in 'postgres cash-postgres:17.12-alpine-20261209' 'minio cash-minio:chainguard-20261208'; do
  read -r component image <<< "$pair"
  if [[ ${MUMIX_CI_REBUILD:-} == 1 ]] && ci_disposable || ! docker image inspect "$image" >/dev/null 2>&1; then
    context=infra; dockerfile="infra/$component.Dockerfile"
    if ! docker build --file "$dockerfile" --tag "$image" "$context"; then
      printf 'Cash dependency build failed: %s\n' "$component" >&2
      if ! ci_disposable; then exit 1; fi
      failed=1
    fi
  fi
done
if [[ ${MUMIX_CI_REBUILD:-} == 1 ]] && ci_disposable || ! docker image inspect "${MUMIX_CI_SCANNER_IMAGE:-shared-scanner:20261209-shared1}" >/dev/null 2>&1; then
  if ! bash ../../infra/scanner/manage.sh build; then
    if ! ci_disposable; then exit 1; fi
    failed=1
  fi
fi
exit "$failed"
