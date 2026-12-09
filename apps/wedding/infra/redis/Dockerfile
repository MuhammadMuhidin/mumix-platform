# Keep the official Redis 7 runtime and existing data UID/GID; patch the OS.
FROM redis:7.4.12-alpine@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe
USER root
RUN apk upgrade --no-cache \
    && test "$(id -u redis):$(id -g redis)" = 999:1000 \
    && redis-server --version | grep -F 'v=7.4.12'
COPY --chmod=0555 runtime.sh /usr/local/bin/wedding-redis.sh
USER 999:1000
RUN --network=none test -w /data && test -w /tmp && test -x /usr/local/bin/wedding-redis.sh
