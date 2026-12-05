#!/usr/bin/env bash
set -euo pipefail
revision=$(git rev-parse HEAD)
reports=.local/security
mkdir -p "$reports"
failed=0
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
mapfile -t services < <(sed -nE 's/^(x-minio: \&minio |    image: )([^ ]+@sha256:[a-f0-9]+)$/\2/p' docker-compose.yml)
scanner=$(sed -nE 's/^    image: (mumix-cash-scanner:[^ ]+)$/\1/p' docker-compose.yml)
[[ ${#services[@]} -eq 2 && -n "$scanner" && "$scanner" != *
for image in "${images[@]}"; do
  name=${image%%:*}
  report="$reports/${name##*/}.json"
  # Never use a stale report or silently pull a different image.
  rm -f -- "$report"
  printf '\n=== Image security: %s ===\n' "$image"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    echo "Missing tested local image: $image" >&2
    failed=1
    continue
  fi
  "$cache/trivy-0.76.2" image --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
      --format json --output "$report" "$image" || failed=1
  # Keep the complete report artifact and expose actionable findings in the CI log.
  python3 - "$report" <<'PY' || failed=1
import collections, json, sys
with open(sys.argv[1], encoding='utf-8') as stream:
    report = json.load(stream)
if not isinstance(report.get('Results'), list):
    sys.exit('Incomplete Trivy report.')
counts = collections.Counter()
for result in report['Results']:
    for vuln in result.get('Vulnerabilities') or []:
        severity = vuln.get('Severity', 'UNKNOWN')
        counts[severity] += 1
        print(' | '.join(str(value) for value in (
            result.get('Target', ''), vuln.get('VulnerabilityID', ''),
            severity, vuln.get('PkgName', ''), vuln.get('InstalledVersion', ''),
            vuln.get('FixedVersion') or 'no fix reported')))
print(f"HIGH: {counts['HIGH']}, CRITICAL: {counts['CRITICAL']}")
if counts['HIGH'] or counts['CRITICAL']:
    sys.exit(1)
PY
done
exit "$failed"
\n'* ]] || { echo 'Incomplete Cash image inventory' >&2; exit 1; }
images=("mumix-cash-runtime:$revision" "mumix-cash-operator:$revision" "${services[@]}" "$scanner")
for image in "${images[@]}"; do
  name=${image%%:*}
  report="$reports/${name##*/}.json"
  # Never use a stale report or silently pull a different image.
  rm -f -- "$report"
  printf '\n=== Image security: %s ===\n' "$image"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    echo "Missing tested local image: $image" >&2
    failed=1
    continue
  fi
  "$cache/trivy-0.76.2" image --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
      --format json --output "$report" "$image" || failed=1
  # Keep the complete report artifact and expose actionable findings in the CI log.
  python3 - "$report" <<'PY' || failed=1
import collections, json, sys
with open(sys.argv[1], encoding='utf-8') as stream:
    report = json.load(stream)
if not isinstance(report.get('Results'), list):
    sys.exit('Incomplete Trivy report.')
counts = collections.Counter()
for result in report['Results']:
    for vuln in result.get('Vulnerabilities') or []:
        severity = vuln.get('Severity', 'UNKNOWN')
        counts[severity] += 1
        print(' | '.join(str(value) for value in (
            result.get('Target', ''), vuln.get('VulnerabilityID', ''),
            severity, vuln.get('PkgName', ''), vuln.get('InstalledVersion', ''),
            vuln.get('FixedVersion') or 'no fix reported')))
print(f"HIGH: {counts['HIGH']}, CRITICAL: {counts['CRITICAL']}")
if counts['HIGH'] or counts['CRITICAL']:
    sys.exit(1)
PY
done
exit "$failed"
