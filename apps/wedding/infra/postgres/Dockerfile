# Same hardened official Alpine approach as Cash/Booking; keep Wedding major 16.
FROM postgres:16.16-alpine3.24@sha256:6d14bd89e560af73e76c1ce98b4f1a655b54df8799135d84e857d2b5e9607da8
USER root
RUN apk upgrade --no-cache \
    && rm -f /usr/local/bin/gosu \
    && test "$(id -u postgres)" = 70 \
    && postgres --version | grep -Fx 'postgres (PostgreSQL) 16.16' \
    && command -v pg_dump && command -v pg_restore
ENV PGDATA=/var/lib/postgresql/data HOME=/var/lib/postgresql
USER 70:70
RUN --network=none test -w "$PGDATA" && test "$(id -u)" = 70
