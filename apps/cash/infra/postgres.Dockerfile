# PostgreSQL 17 stays on its existing major; public Wolfi package assembly.
FROM docker.io/chainguard/wolfi-base:latest@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd
USER root
RUN addgroup -g 999 postgres && adduser -u 999 -G postgres -h /var/lib/postgresql -s /bin/sh -D postgres \
    && apk add --no-cache postgresql-17 postgresql-17-client postgresql-17-oci-entrypoint \
       gosu glibc-locale-en glibc-locale-posix posix-libc-utils bash coreutils \
    && mkdir -p /var/lib/postgres/initdb /var/lib/postgresql/data /run/postgresql \
    && chown -R postgres:postgres /var/lib/postgresql /run/postgresql \
    && chmod 0700 /var/lib/postgresql/data && chmod 3777 /run/postgresql \
    && postgres --version | grep -E '^postgres \(PostgreSQL\) 17\.' \
    && test -x /usr/bin/docker-entrypoint.sh && command -v pg_dump && command -v pg_restore
ENV PGDATA=/var/lib/postgresql/data LANG=en_US.UTF-8 PG_MAJOR=17 HOME=/var/lib/postgresql
# Wolfi PostgreSQL >=14 reads initialization hooks from this directory.
COPY --chmod=0555 init-db.sh /var/lib/postgres/initdb/01-roles.sh
COPY --chmod=0555 verify-db-auth.sh /usr/local/bin/cash-verify-db-auth
RUN test -x /var/lib/postgres/initdb/01-roles.sh && test -x /usr/local/bin/cash-verify-db-auth
WORKDIR /var/lib/postgresql
USER 999:999
EXPOSE 5432
STOPSIGNAL SIGINT
ENTRYPOINT ["/usr/bin/docker-entrypoint.sh"]
CMD ["postgres"]
