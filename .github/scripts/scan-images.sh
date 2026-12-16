#!/usr/bin/env bash
set -euo pipefail
(( $# > 0 )) || { echo 'No image references supplied.' >&2; exit 2; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
curl -fsSL --retry 3 https://github.com/aquasecurity/trivy/releases/download/v0.76.2/trivy_0.76.2_Linux-64bit.tar.gz -o "$tmp/archive"
echo "bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf  $tmp/archive" | sha256sum -c -
tar -xzf "$tmp/archive" -C "$tmp" trivy
failed=0
trivy_docker=()
if [[ ${MUMIX_WSL_CI:-} == 1 ]]; then
  source "$(dirname -- "${BASH_SOURCE[0]}")/../../infra/runner/ci-environment.sh"
  ci_disposable || exit 2
  trivy_docker=(--docker-host "unix:///run/user/$(id -u)/docker.sock")
fi
for image in "$@"; do
  if ! docker image inspect "$image" >/dev/null; then
    echo "Missing tested local image: $image" >&2
    failed=1
    continue
  fi
  printf '\n=== Scan tested image: %s ===\n' "$image"
  "$tmp/trivy" image "${trivy_docker[@]}" --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$image" || failed=1
done
exit "$failed"
