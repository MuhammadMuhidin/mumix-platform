#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
mode=${1:?scan mode}
# Only committed source is mounted; never expose the production .env or Docker socket to scanners.
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
chmod 755 "$tmp"
if [[ "$mode" =~ ^(sast|sca|secret|config)$ ]]; then
  git archive HEAD | tar -x -C "$tmp"
fi
trivy_image=${TRIVY_IMAGE:-ghcr.io/aquasecurity/trivy:0.76.1}
case "$mode" in
  sast)
    docker run --rm -v "$tmp:/src:ro" -w /src semgrep/semgrep:1.186.0 semgrep scan --config p/owasp-top-ten --metrics=off --error .
    ;;
  secret)
    docker run --rm -v "$tmp:/src:ro" ghcr.io/gitleaks/gitleaks:v8.24.3 dir /src --redact --no-banner
    ;;
  sca)
    docker run --rm -v "$tmp:/src:ro" "$trivy_image" fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 /src
    ;;
  config)
    docker run --rm -v "$tmp:/src:ro" "$trivy_image" config --severity HIGH,CRITICAL --exit-code 1 /src
    ;;
  container|sbom)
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
    docker run --rm --network "${ZAP_NETWORK:-proxy}" ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t "${ZAP_TARGET:-http://web-frontend:3000}" -I
    ;;
  *) exit 2 ;;
esac
