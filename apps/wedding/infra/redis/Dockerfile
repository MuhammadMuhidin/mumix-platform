# Redis 7.4.12 and these package levels passed raw Trivy and ACL/AOF checks in CI 47477892090.
FROM redis:7-alpine@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe
RUN apk add --no-cache 'busybox=1.37.0-r21' 'busybox-binsh=1.37.0-r21' 'ssl_client=1.37.0-r21' 'libcrypto3=3.5.10-r0' 'libssl3=3.5.10-r0'
# Redis owns the image's data directory; existing volumes must remain writable by redis.
USER redis:redis
RUN test -w /data
