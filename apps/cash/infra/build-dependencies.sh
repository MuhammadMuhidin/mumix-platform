#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
git diff --quiet HEAD -- infra/postgres.Dockerfile infra/minio.Dockerfile infra/scanner.Dockerfile infra/*.dockerignore infra/init-db.sh infra/verify-db-auth.sh infra/storage-init.sh || { echo 'Commit dahulu input image dependency.' >&2; exit 1; }
for pair in 'postgres mumix-cash-postgres:17-wolfi-20261209' 'minio mumix-cash-minio:chainguard-20261208' 'scanner mumix-cash-scanner:20261208'; do
  read -r component image <<< "$pair"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    docker build --file "infra/$component.Dockerfile" --tag "$image" infra
  fi
done
