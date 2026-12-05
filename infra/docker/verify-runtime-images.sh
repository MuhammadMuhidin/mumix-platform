#!/usr/bin/env bash
# Targeted image checks on disposable CI runners, never a release attestation.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ ${MUMIX_DISPOSABLE:-} == 1 ]] || { echo 'Disposable runner required.' >&2; exit 2; }
component=${1:-}
tag="mumix-runtime-check-$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
containers=()
images=()
cleanup() {
  local code=$?
  trap - EXIT
  for container in "${containers[@]}"; do docker rm -fv "$container" >/dev/null || code=1; done
  for image in "${images[@]}"; do docker image rm "$image" >/dev/null || code=1; done
  exit "$code"
}
trap cleanup EXIT
docker info >/dev/null
case "$component" in
  wedding-core|wedding-frontend)
    case "$component" in wedding-core) context=apps/wedding/services/auth-service ;; *) context=apps/wedding/services/web-frontend ;; esac
    image="$tag:$component"
    docker build --tag "$image" "$context"
    images+=("$image")
    bash .github/scripts/scan-images.sh "$image"
    [[ $(docker image inspect --format '{{.Config.User}}' "$image") == 65532:65532 ]]
    docker run --rm --network none --entrypoint /usr/local/bin/node "$image" -e 'if (process.getuid() !== 65532 || require("node:fs").existsSync("/usr/local/lib/node_modules/npm")) process.exit(1)'
    ;;
  scanner-integration)
    cmp apps/cash/infra/scanner/Dockerfile apps/booking/infra/scanner/Dockerfile
    for product in cash booking; do
      image=$(sed -nE "s/^    image: (mumix-$product-scanner:[a-zA-Z0-9_.-]+)$/\\1/p" "apps/$product/docker-compose.yml")
      [[ "$image" =~ ^mumix-$product-scanner:[a-zA-Z0-9_.-]+$ ]]
      if docker image inspect "$image" >/dev/null 2>&1; then echo 'Unexpected existing release image' >&2; exit 1; fi
      docker build --tag "$image" "apps/$product/infra/scanner"
      images+=("$image")
    done
    bash .github/scripts/scan-images.sh "${images[@]}"
    for image in "${images[@]}"; do
      name="$tag-${#containers[@]}"
      docker create --name "$name" --network none -e CLAMAV_NO_FRESHCLAMD=true -e CLAMD_STARTUP_TIMEOUT=300 "$image" >/dev/null
      containers+=("$name")
      docker start "$name" >/dev/null
      ready=0
      for ((i=0;i<90;i++)); do
        if [[ $(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$name") == healthy ]]; then ready=1; break; fi
        sleep 2
      done
      [[ "$ready" == 1 ]]
      printf '%s\n' 'clean synthetic fixture' | docker exec -i "$name" clamdscan --stream -
    done
    ;;
  *) echo 'Unknown runtime component' >&2; exit 2 ;;
esac
echo 'Targeted runtime checks passed. Full integration and release gates remain required.'
