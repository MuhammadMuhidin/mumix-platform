#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
prefix=$(git rev-parse --show-prefix)
root_tree=HEAD
if [[ -n "$prefix" ]]; then root_tree="HEAD:${prefix%/}"; fi
mode=${1:?scan mode}
# Source scanner images: official Docker Hub repositories, pinned multi-platform indexes.
gitleaks_image=${GITLEAKS_IMAGE:-docker.io/zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f}
semgrep_image=${SEMGREP_IMAGE:-docker.io/semgrep/semgrep:1.186.0@sha256:6e1b04340e60e910fbb4ddbf3c857ab0918f064417ad5ac530014ccb3cf8c8f1}
trivy_image=${TRIVY_IMAGE:-docker.io/aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb}
ensure_image() {
  local image=$1 override=$2 rc
  if docker image inspect "$image" >/dev/null 2>&1; then return 0; fi
  if docker pull "$image"; then return 0; else rc=$?; fi
  printf "Cannot pull scanner image %s. Check registry access, DNS, Docker credentials or set %s to a reviewed image reference. Scan not completed.\n" "$image" "$override" >&2
  return "$rc"
}
if [[ "$mode" == preflight ]]; then
  ensure_image "$gitleaks_image" GITLEAKS_IMAGE
  ensure_image "$semgrep_image" SEMGREP_IMAGE
  ensure_image "$trivy_image" TRIVY_IMAGE
  exit 0
fi
# Only committed source is mounted; never expose the production .env or Docker socket to scanners.
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
chmod 755 "$tmp"
if [[ "$mode" =~ ^(sast|sca|secret|config)$ ]]; then
  git -C "$(git rev-parse --show-toplevel)" archive "$root_tree" | tar -x -C "$tmp"
fi
case "$mode" in
  sast)
    ensure_image "$semgrep_image" SEMGREP_IMAGE
    docker run --rm -v "$tmp:/src:ro" -w /src "$semgrep_image" semgrep scan --config p/owasp-top-ten --metrics=off --error .
    ;;
  secret)
    ensure_image "$gitleaks_image" GITLEAKS_IMAGE
    docker run --rm -v "$tmp:/src:ro" "$gitleaks_image" dir /src --redact --no-banner
    ;;
  sca)
    ensure_image "$trivy_image" TRIVY_IMAGE
    docker run --rm -v "$tmp:/src:ro" "$trivy_image" fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 /src
    ;;
  config)
    ensure_image "$trivy_image" TRIVY_IMAGE
    docker run --rm -v "$tmp:/src:ro" "$trivy_image" config --severity HIGH,CRITICAL --exit-code 1 /src
    ;;
  container|sbom)
    ensure_image "$trivy_image" TRIVY_IMAGE
    mapfile -t images < <(docker compose images -q | sort -u | grep -v '^$')
    (("${#images[@]}" > 0)) || { echo 'Start the stack before image scans.' >&2; exit 1; }
    for image in "${images[@]}"; do
      docker image save "$image" -o "$tmp/image.tar"
      if [[ "$mode" == container ]]; then
        docker run --rm -v "$tmp:/scan:ro" "$trivy_image" image --input /scan/image.tar --scanners vuln --severity HIGH,CRITICAL --exit-code 1
      else
        docker run --rm -v "$tmp:/scan:ro" "$trivy_image" image --input /scan/image.tar --format cyclonedx > "security-sbom-${image#sha256:}.json"
      fi
      rm -f "$tmp/image.tar"
    done
    ;;
  dast)
    # Baseline passive checks only; require explicit target acknowledgment.
    [[ ${SECURITY_DAST_STAGING:-0} == 1 ]] || { echo 'Set SECURITY_DAST_STAGING=1 on an isolated staging stack.' >&2; exit 1; }
    docker run --rm --network "${ZAP_NETWORK:-proxy}" ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t "${ZAP_TARGET:-http://frontend:3000}" -I
    ;;
  *) exit 2 ;;
esac
