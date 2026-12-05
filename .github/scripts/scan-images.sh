#!/usr/bin/env bash
set -euo pipefail
(( $# > 0 )) || { echo 'No image references supplied.' >&2; exit 2; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
curl -fsSL --retry 3 https://github.com/aquasecurity/trivy/releases/download/v0.76.2/trivy_0.76.2_Linux-64bit.tar.gz -o "$tmp/archive"
echo "bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf  $tmp/archive" | sha256sum -c -
tar -xzf "$tmp/archive" -C "$tmp" trivy
failed=0
for image in "$@"; do
  if ! docker image inspect "$image" >/dev/null; then
    echo "Missing tested local image: $image" >&2
    failed=1
    continue
  fi
  # The raw finding remains visible; only the exact reviewed SILO digest is
  # eligible for the fixed-CVE assessment. No other image uses this policy.
  if [[ "$image" == 'docker.io/pgsty/silo:RELEASE.2026-11-12T00-00-00Z@sha256:c20d112390b9a9ce8c11b8af95ad35bcaa62f4759663c09c936cd8d2b511f329' ]]; then
    report_dir=${SILO_REPORT_DIR:-"$tmp/silo"}
    mkdir -p "$report_dir"
    image_id=$(docker image inspect --format '{{.Id}}' "$image")
    if ! "$tmp/trivy" image --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 0 --format json --output "$report_dir/raw.json" "$image"; then
      failed=1; continue
    fi
    # Verify binary release identity before the narrow assessment.
    if ! version=$(docker run --rm --network none --entrypoint /usr/bin/silo "$image" --version) ||
       ! grep -Fq 'RELEASE.2026-11-12T00-00-00Z' <<< "$version" ||
       ! grep -Fq '44e848fedf8c' <<< "$version"; then
      failed=1; continue
    fi
    python3 "$(dirname "$0")/assess-silo-scan.py" "$report_dir/raw.json" "$image_id" "$report_dir/assessment.json" || failed=1
  else
    "$tmp/trivy" image --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$image" || failed=1
  fi
done
exit "$failed"
