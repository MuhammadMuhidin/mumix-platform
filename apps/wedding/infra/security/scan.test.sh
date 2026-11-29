#!/usr/bin/env bash
set -euo pipefail
scan=$(cd "$(dirname "$0")" && pwd)/scan.sh
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/repo/apps/wedding/infra/security"
cp "$scan" "$tmp/repo/apps/wedding/infra/security/scan.sh"
scan="$tmp/repo/apps/wedding/infra/security/scan.sh"
export LOG="$tmp/docker.log"
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf "%s\n" "$*" >> "$LOG"
case "$1" in
  image) exit "${INSPECT_RC:-1}" ;;
  pull) exit "${PULL_RC:-0}" ;;
  run)
    for mount in "$@"; do
      if [[ $mount == *:/src:ro ]]; then
        snapshot=${mount%:/src:ro}
        test -f "$snapshot/product-marker" && test ! -e "$snapshot/root-marker" || exit 98
      fi
    done
    exit "${SCAN_RC:-0}" ;;
  *) exit 99 ;;
esac
MOCK
chmod +x "$tmp/bin/docker"
export PATH="$tmp/bin:$PATH"
cd "$tmp/repo"
git init -q
touch root-marker apps/wedding/product-marker
git add root-marker apps/wedding
git -c user.name=Test -c user.email=test@example.invalid commit -qm baseline
unset GITLEAKS_IMAGE SEMGREP_IMAGE TRIVY_IMAGE INSPECT_RC PULL_RC SCAN_RC
bash -n "$scan"
bash "$scan" preflight
test "$(grep -c "^pull " "$LOG")" -eq 3
grep -q "^pull docker.io/zricethezav/gitleaks:v8.30.1@sha256:" "$LOG"
grep -q "^pull docker.io/semgrep/semgrep:1.186.0@sha256:" "$LOG"
grep -q "^pull docker.io/aquasec/trivy:0.76.2@sha256:" "$LOG"
: > "$LOG"
INSPECT_RC=0 bash "$scan" preflight
! grep -q "^pull " "$LOG" || exit 1
: > "$LOG"
GITLEAKS_IMAGE=example.invalid/reviewed:gitleaks bash "$scan" secret
grep -q "^pull example.invalid/reviewed:gitleaks$" "$LOG"
grep -q "^run .*example.invalid/reviewed:gitleaks dir /src --redact --no-banner$" "$LOG"
: > "$LOG"
rc=0; PULL_RC=125 bash "$scan" secret || rc=$?
test "$rc" -eq 125
! grep -q "^run " "$LOG" || exit 1
: > "$LOG"
rc=0; SCAN_RC=1 bash "$scan" secret || rc=$?
test "$rc" -eq 1
test "$(grep -c "^run " "$LOG")" -eq 1
for mode in sast sca config; do bash "$scan" "$mode"; done
grep -q "semgrep scan --config p/owasp-top-ten --metrics=off --error" "$LOG"
grep -q "fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1" "$LOG"
grep -q "config --severity HIGH,CRITICAL --exit-code 1" "$LOG"
echo "Scanner registry regression tests passed."
