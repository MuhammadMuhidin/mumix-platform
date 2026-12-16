#!/usr/bin/env bash
set -euo pipefail
revision=$(git rev-parse HEAD)
reports=.local/security
mkdir -p "$reports"
failed=0
trivy_docker=()
if [[ ${MUMIX_WSL_CI:-} == 1 ]]; then
  source "../../infra/runner/ci-environment.sh"
  ci_disposable || exit 2
  trivy_docker=(--docker-host "unix:///run/user/$(id -u)/docker.sock")
fi
npm audit --audit-level=high --json >"$reports/dependencies.json" || failed=1
npm audit --prefix infra/operator --audit-level=high --json >"$reports/operator-dependencies.json" || failed=1
npm run lint || failed=1
sh infra/secret-scan.sh || failed=1
cache=${TRIVY_TOOL_DIR:-.local/tools}
mkdir -p "$cache"
if ! [[ -x "$cache/trivy-0.76.2" ]]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --retry 3 https://github.com/aquasecurity/trivy/releases/download/v0.76.2/trivy_0.76.2_Linux-64bit.tar.gz -o "$tmp/archive"
  echo "bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf  $tmp/archive" | sha256sum -c -
  tar -xzf "$tmp/archive" -C "$tmp" trivy
  install -m 0755 "$tmp/trivy" "$cache/trivy-0.76.2"
fi
# Resolve every actual dependency image, including the locally built scanner.
# A missing or extra service image is an error, not a silent skip.
service_list=$(COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml config --images postgres minio storage-init | sort -u)
mapfile -t services <<<"$service_list"
[[ ${#services[@]} -eq 2 && -n "${services[0]}" ]] || { echo "Unexpected Cash dependency image list" >&2; exit 1; }
images=("cash-frontend:$revision" "cash-operator:$revision" "${services[@]}" shared-scanner:20261209-shared1)
# Preserve the concrete image identities alongside their scan reports.
: > "$reports/image-identities.txt"
for image in "${images[@]}"; do
  name=${image%%:*}
  printf '\n=== Scan tested image: %s ===\n' "$image"
  if ! docker image inspect "$image" >/dev/null; then
    echo "Missing tested local image: $image" >&2
    failed=1
    continue
  fi
  if image_id=$(docker image inspect --format '{{.Id}}' "$image") && [[ $image_id =~ ^sha256:[a-f0-9]{64}$ ]]; then
    printf '%s %s\n' "$image_id" "$image" | tee -a "$reports/image-identities.txt"
  else
    echo "Cannot record image identity: $image" >&2
    failed=1
  fi
  report="$reports/${name##*/}.json"
  "$cache/trivy-0.76.2" image "${trivy_docker[@]}" --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
      --format json --output "$report" "$image" || failed=1
  if [[ -s "$report" ]]; then
    # Keep the complete JSON artifact, and make the failure visible in the workflow log.
    "$cache/trivy-0.76.2" convert --format table "$report" || failed=1
  else
    echo "Missing security report: $report" >&2
    failed=1
  fi
done
exit "$failed"
