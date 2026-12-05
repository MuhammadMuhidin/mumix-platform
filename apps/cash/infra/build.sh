#!/usr/bin/env bash
set -euo pipefail
release=$(git rev-parse HEAD)
# Build only from a reviewed tree so the tag identifies its inputs.
git diff --quiet HEAD -- Dockerfile .dockerignore package*.json next*.ts tsconfig.json scripts prisma prisma.config.ts src infra/operator infra/scanner infra/migrations.sha256 || { echo "Commit dahulu input build." >&2; exit 1; }
if [[ -n $(git ls-files --others --exclude-standard -- src prisma infra/scanner) ]]; then
  echo "Ada input build yang belum terlacak." >&2; exit 1
fi
options=()
if [[ -n ${BUILD_CA:-} ]]; then options+=(--secret "id=build_ca,src=$BUILD_CA"); fi
# Scanner has an independently versioned, product-local image tag. Keep its
# signature-volume contract; change tag when the runtime contract changes.
scanner="mumix-cash-scanner:1.5.5-busybox-r32-openssl-3.5.10-r0-nonroot1"
if ! docker image inspect "$scanner" >/dev/null 2>&1; then
  docker build -t "$scanner" infra/scanner
fi
for target in operator runtime; do
  image="mumix-cash-$target:$release"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    docker build "${options[@]}" --target "$target" --label "org.opencontainers.image.revision=$release" -t "$image" .
  fi
done
