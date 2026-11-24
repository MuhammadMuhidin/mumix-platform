FROM golang:1.24-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0
RUN --mount=type=cache,id=wedding-go-mod,target=/go/pkg/mod --mount=type=cache,id=wedding-go-build,target=/root/.cache/go-build \
    apk add --no-cache git \
    && git clone --depth 1 --branch RELEASE.2025-10-15T17-29-55Z https://github.com/minio/minio.git . \
    && test "$(git rev-parse HEAD)" = 9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a \
    && go build -tags kqueue -trimpath \
       -ldflags "$(MINIO_RELEASE=RELEASE go run buildscripts/gen-ldflags.go)" \
       -o /out/minio .

FROM alpine:3.23
RUN addgroup -S minio && adduser -S -G minio minio \
    && mkdir /data && chown minio:minio /data
COPY --chmod=0755 --from=build /out/minio /usr/local/bin/minio
COPY --from=build /src/LICENSE /src/CREDITS /licenses/
USER minio
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
CMD ["server", "/data"]
