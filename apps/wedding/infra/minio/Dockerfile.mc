FROM golang:1.24-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0
RUN --mount=type=cache,id=wedding-go-mod,target=/go/pkg/mod --mount=type=cache,id=wedding-go-build,target=/root/.cache/go-build \
    apk add --no-cache git ca-certificates \
    && git clone --depth 1 --branch RELEASE.2025-08-13T08-35-41Z https://github.com/minio/mc.git . \
    && test "$(git rev-parse HEAD)" = 7394ce0dd2a80935aded936b09fa12cbb3cb8096 \
    && go build -mod=readonly -trimpath \
       -ldflags "$(MC_RELEASE=RELEASE go run buildscripts/gen-ldflags.go 2025-08-13T08:35:41Z)" \
       -o /out/mc . \
    && /out/mc --version

FROM alpine:3.23
RUN addgroup -S provision && adduser -S -G provision provision
COPY --from=build /out/mc /usr/local/bin/mc
COPY --from=build /src/LICENSE /src/CREDITS /licenses/
COPY runtime-policy.json /policy.json
COPY provision.sh /usr/local/bin/provision.sh
USER provision
ENTRYPOINT ["/bin/sh", "/usr/local/bin/provision.sh"]
