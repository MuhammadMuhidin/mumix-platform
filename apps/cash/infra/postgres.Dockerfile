# Public Docker Official Image, PostgreSQL 17.12 (CI 216: Wolfi 17.10-r1 was vulnerable).
# Candidate only; the existing engine-change guard requires a verified production cutover.
FROM postgres:17.12-alpine3.24@sha256:077a1443ef005d4b796aff69027438245e61d5eebc7901c1dd8cbad43b88438f
USER root
# Patch installed distribution packages; no new toolchains in runtime.
# gosu is used only by the upstream root entrypoint branch. This image always
# starts as postgres, so the redundant vulnerable privilege-switch binary is removed.
# Keep the Alpine security floors even if the base ships older packages.
RUN apk add --no-cache --upgrade \
    'busybox>=1.37.0-r33' \
    'busybox-binsh>=1.37.0-r33' \
    'ssl_client>=1.37.0-r33' \
    'krb5-libs>=1.22.4-r0' \
    && rm -f /usr/local/bin/gosu \
    && test "$(id -u postgres)" = 70 \
    && test -x /usr/local/bin/docker-entrypoint.sh \
    && test -d /docker-entrypoint-initdb.d \
    && postgres --version | grep -Fx 'postgres (PostgreSQL) 17.12' \
    && command -v pg_dump && command -v pg_restore
ENV PGDATA=/var/lib/postgresql/data HOME=/var/lib/postgresql
COPY --chmod=0555 init-db.sh /docker-entrypoint-initdb.d/01-roles.sh
COPY --chmod=0555 verify-db-auth.sh /usr/local/bin/cash-verify-db-auth
USER 70:70
RUN --network=none test "$(id -u)" = 70 \
    && test -w "$PGDATA" \
    && test -x /docker-entrypoint-initdb.d/01-roles.sh \
    && postgres --version | grep -Fx 'postgres (PostgreSQL) 17.12' \
    && test -x /usr/local/bin/cash-verify-db-auth
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["postgres"]
