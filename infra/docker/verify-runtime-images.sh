#!/usr/bin/env bash
# Targeted image checks on disposable CI runners, never a release attestation.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ ${MUMIX_DISPOSABLE:-} == 1 ]] || { echo 'Disposable runner required.' >&2; exit 2; }
component=${1:-}
tag="mumix-runtime-check-$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
containers=()
images=()
fixture=''
cleanup() {
  local code=$?
  trap - EXIT
  for container in "${containers[@]}"; do docker rm -fv "$container" >/dev/null || code=1; done
  for image in "${images[@]}"; do docker image rm "$image" >/dev/null || code=1; done
  if [[ -n "$fixture" ]]; then rm -rf -- "$fixture" || code=1; fi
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
  cash-operator|order-operator|wedding-migration|wedding-backend)
    # Explore a public Wolfi base only in CI. Record its resolved digest and
    # installed package versions before considering a production pin.
    docker pull cgr.dev/chainguard/wolfi-base:latest
    wolfi=$(docker image inspect --format '{{index .RepoDigests 0}}' cgr.dev/chainguard/wolfi-base:latest)
    [[ "$wolfi" =~ ^cgr\.dev/chainguard/wolfi-base@sha256:[a-f0-9]{64}$ ]]
    printf 'Candidate base: %s\n' "$wolfi"
    fixture=$(mktemp -d)
    # Removed together with other candidate resources by cleanup().
    image="$tag:$component"
    case "$component" in
      cash-operator|order-operator)
        product=${component%-operator}
        context="apps/$product"
        cp "$context/Dockerfile" "$fixture/Dockerfile"
        source=operator
        extra_packages='libssl3 libcrypto3 libstdc++ libgcc zlib'
        ;;
      wedding-migration)
        context=apps/wedding/services/auth-service
        # The original migration Dockerfile has one unnamed build stage.
        sed '1s/$/ AS migration-source/' apps/wedding/infra/deploy/migrate.Dockerfile > "$fixture/Dockerfile"
        source=migration-source
        extra_packages='libssl3 libcrypto3 libstdc++ libgcc zlib'
        ;;
      wedding-backend)
        context=apps/wedding/services
        # Name only the last (runtime) stage, retaining the real domain builds.
        sed '/^FROM node:24-bookworm-slim@sha256:[a-f0-9]*$/s/$/ AS backend-source/' "$context/backend/Dockerfile" > "$fixture/Dockerfile"
        source=backend-source
        extra_packages='libstdc++ libgcc zlib ffmpeg-7'
        ;;
    esac
    # Keep Wolfi's package database intact. Do not copy Debian shared libraries,
    # package managers or OS metadata into the candidate.
    cat >> "$fixture/Dockerfile" <<DOCKERFILE

FROM $wolfi AS candidate
USER 0
RUN apk add --no-cache $extra_packages
COPY --from=$source /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=$source --chown=65532:65532 /app /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
DOCKERFILE
    if [[ "$component" == wedding-migration ]]; then
      cat >> "$fixture/Dockerfile" <<'DOCKERFILE'
COPY --from=migration-source /usr/local/bin/prisma-schema-engine /usr/local/bin/prisma-schema-engine
ENV PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine
DOCKERFILE
    fi
    cat >> "$fixture/Dockerfile" <<'DOCKERFILE'
USER 65532:65532
RUN --network=none node --version
DOCKERFILE
    docker build --target candidate --file "$fixture/Dockerfile" --tag "$image" "$context"
    images+=("$image")
    docker run --rm --network none --entrypoint /bin/sh "$image" -ec 'apk info -v; node -e "if(process.getuid()!==65532 || require(\"node:fs\").existsSync(\"/usr/local/lib/node_modules/npm\"))process.exit(1)"'
    # Retain strict scanner exit code; runtime smoke is useful even if the base
    # has a newly published advisory. The job cannot pass a failed scan.
    scan_rc=0
    bash .github/scripts/scan-images.sh "$image" || scan_rc=$?
    case "$component" in
      cash-operator|order-operator|wedding-migration)
        docker run --rm --network none --entrypoint /bin/sh "$image" -ec '
          test -x node_modules/.bin/prisma
          node_modules/.bin/prisma --version
          node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script >/dev/null
        '
        if [[ "$component" != wedding-migration ]]; then
          docker run --rm --network none --entrypoint node "$image" --input-type=module -e 'import argon2 from "argon2"; import {Pool} from "pg"; const h=await argon2.hash("operator-smoke");if(!await argon2.verify(h,"operator-smoke")||typeof Pool!=="function")process.exit(1)'
        fi
        if [[ "$component" == cash-operator ]]; then
          docker run --rm --network none --entrypoint /bin/sh "$image" -ec 'sha256sum -c infra/migrations.sha256; node_modules/.bin/tsx --version'
        fi
        ;;
      wedding-backend)
        docker run --rm --network none --entrypoint /bin/sh "$image" -ec '
          ffmpeg -version
          ffprobe -version
          ffmpeg -nostdin -v error -f lavfi -i color=c=black:s=160x90:r=10 -f lavfi -i sine=frequency=1000 -t 1 -c:v libx264 -pix_fmt yuv420p -c:a aac /tmp/fixture.mp4
          node -e "(async()=>{const fs=require(\"node:fs/promises\");const c=require(\"/app/media/dist/shared/codecs.js\");const b=await fs.readFile(\"/tmp/fixture.mp4\");await c.validateUpload(b,\"video/mp4\");await fs.writeFile(\"/tmp/result.mp4\",await c.renderVideo(b))})().catch(e=>{console.error(e);process.exit(1)})"
          test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 /tmp/result.mp4)" = 1280,720
          test "$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 /tmp/result.mp4)" = aac
        '
        ;;
    esac
    (( scan_rc == 0 )) || exit "$scan_rc"
    ;;
  wedding-redis)
    docker pull redis:7-alpine
    redis_base=$(docker image inspect --format '{{index .RepoDigests 0}}' redis:7-alpine)
    [[ "$redis_base" =~ ^(redis|docker\.io/library/redis)@sha256:[a-f0-9]{64}$ ]]
    printf 'Candidate Redis base: %s\n' "$redis_base"
    image="$tag:redis"
    docker build --tag "$image" - <<DOCKERFILE
FROM $redis_base
RUN apk add --no-cache 'busybox>=1.37.0-r21' 'busybox-binsh>=1.37.0-r21' 'ssl_client>=1.37.0-r21' 'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0'
DOCKERFILE
    images+=("$image")
    docker run --rm --network none --entrypoint /bin/sh "$image" -ec 'apk info -v; redis-server --version | grep "v=7\."'
    bash .github/scripts/scan-images.sh "$image"
    for kind in app persistent; do
      name="$tag-$kind"
      docker create --name "$name" --network none \
        -e AUTH_REDIS_PASSWORD=synthetic-auth-only -e INVITATION_REDIS_PASSWORD=synthetic-invitation-only \
        -e REDIS_PASSWORD=synthetic-queue-only \
        --mount "type=bind,src=$PWD/apps/wedding/infra/redis/runtime.sh,dst=/usr/local/bin/wedding-redis.sh,readonly" \
        "$image" sh /usr/local/bin/wedding-redis.sh "$kind" >/dev/null
      containers+=("$name")
      docker start "$name" >/dev/null
      health=health
      [[ "$kind" != app ]] || health=app-health
      ready=0
      for ((i=0;i<30;i++)); do
        if docker exec "$name" sh /usr/local/bin/wedding-redis.sh "$health"; then ready=1; break; fi
        sleep 1
      done
      [[ "$ready" == 1 ]]
      if [[ "$kind" == app ]]; then
        docker exec "$name" sh -ec '
          test "$(REDISCLI_AUTH="$AUTH_REDIS_PASSWORD" redis-cli --user auth --raw -e SET auth:fixture value)" = OK
          if REDISCLI_AUTH="$AUTH_REDIS_PASSWORD" redis-cli --user auth -e SET inv:fixture denied; then exit 1; fi
          if REDISCLI_AUTH="$INVITATION_REDIS_PASSWORD" redis-cli --user invitation -e GET auth:fixture; then exit 1; fi
        '
        docker restart "$name" >/dev/null
        for ((i=0;i<30;i++)); do
          if docker exec "$name" sh -ec 'test "$(REDISCLI_AUTH="$AUTH_REDIS_PASSWORD" redis-cli --user auth --raw -e GET auth:fixture)" = value'; then break; fi
          [[ $i -lt 29 ]] || exit 1
          sleep 1
        done
      else
        docker exec "$name" sh -ec 'test "$(REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --raw -e SET fixture value)" = OK'
        docker restart "$name" >/dev/null
        for ((i=0;i<30;i++)); do
          if docker exec "$name" sh -ec 'test "$(REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --raw -e GET fixture)" = value'; then break; fi
          [[ $i -lt 29 ]] || exit 1
          sleep 1
        done
      fi
    done
    ;;
  storage-review)
    bash infra/docker/verify-image-candidates.sh storage
    ;;
  *) echo 'Unknown runtime component' >&2; exit 2 ;;
esac
echo 'Targeted runtime checks passed. Full integration and release gates remain required.'
