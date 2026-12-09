#!/usr/bin/env bash
set -euo pipefail
release=$(git rev-parse HEAD)
failed=0
if ! bash infra/build-dependencies.sh; then
  if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted ]]; then exit 1; fi
  failed=1
fi
# Build only from a reviewed tree so the tag identifies its inputs.
git diff --quiet HEAD -- Dockerfile .dockerignore package*.json next*.ts tsconfig.json scripts prisma prisma.config.ts src infra/operator infra/migrations.sha256 || { echo "Commit dahulu input build." >&2; exit 1; }
if [[ -n $(git ls-files --others --exclude-standard -- src prisma) ]]; then
  echo "Ada input build yang belum terlacak." >&2; exit 1
fi
options=()
if [[ -n ${BUILD_CA:-} ]]; then options+=(--secret "id=build_ca,src=$BUILD_CA"); fi
for target in operator runtime; do
  component=$target
  [[ $target != runtime ]] || component=frontend
  image="cash-$component:$release"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    if ! docker build "${options[@]}" --target "$target" --label "org.opencontainers.image.revision=$release" -t "$image" .; then
      printf 'Cash image build failed: %s\n' "$target" >&2
      # Only disposable hosted CI may collect independent build failures.
      # Production remains fail-fast.
      if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted ]]; then exit 1; fi
      failed=1
    fi
  fi
done
exit "$failed"
