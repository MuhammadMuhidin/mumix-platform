#!/usr/bin/env bash
set -euo pipefail
product=${1:?product}
case "$product" in landing|cash|order|booking|kos|laundry|absen|shared) ;; *) exit 2 ;; esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
chmod 755 "$tmp"
if [[ $product == shared ]]; then
  git -C "$(git rev-parse --show-toplevel)" archive HEAD packages design-system infra | tar -x -C "$tmp"
  [[ -s "$tmp/infra/scanner/Dockerfile" && -s "$tmp/packages/shared-platform/security.mjs" ]] || exit 1
else
  git -C "$(git rev-parse --show-toplevel)" archive "HEAD:apps/$product" | tar -x -C "$tmp"
  [[ -s "$tmp/Dockerfile" ]] || { echo 'Product archive is empty or incomplete' >&2; exit 1; }
fi
gitleaks=docker.io/zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f
semgrep=docker.io/semgrep/semgrep:1.186.0@sha256:6e1b04340e60e910fbb4ddbf3c857ab0918f064417ad5ac530014ccb3cf8c8f1
trivy=docker.io/aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb
failed=0
# Cash already runs its existing Gitleaks and dependency audits with runtime tests.
if [[ $product != cash ]]; then
  docker run --rm -v "$tmp:/src:ro" "$gitleaks" dir /src --redact --no-banner || failed=1
  # Reuse the persistent host vulnerability database and allow slow first-time
  # downloads; the scan rules stay pinned to the digest-locked Trivy image.
  mkdir -p "${HOME:?}/.cache/trivy"
  # In rootless Docker, container root maps to the invoking host user. An
  # explicit host UID maps to a subordinate UID and cannot write this cache.
  security_options=$(docker info --format '{{json .SecurityOptions}}')
  if [[ $security_options == *rootless* ]]; then
    scanner_user=(--user 0:0)
  else
    scanner_user=(--user "$(id -u):$(id -g)")
  fi
  docker run --rm "${scanner_user[@]}" \
    -e TRIVY_CACHE_DIR=/cache -v "${HOME:?}/.cache/trivy:/cache" \
    -v "$tmp:/src:ro" "$trivy" fs --timeout 30m --scanners vuln --severity HIGH,CRITICAL --exit-code 1 /src || failed=1
fi
docker run --rm -v "$tmp:/src:ro" -w /src "$semgrep" semgrep scan --config p/owasp-top-ten --metrics=off --error . || failed=1
docker run --rm -v "$tmp:/src:ro" "$trivy" config --severity HIGH,CRITICAL --exit-code 1 /src || failed=1
exit "$failed"
