# Exact patch levels validated by Platform CI candidate run 47453287069.
FROM clamav/clamav:1.5.5@sha256:cc5dfc094ba3afcec914ce00a860e9263d24ac6625131fc69c943cdd2bae5f56
RUN apk add --no-cache 'busybox=1.37.0-r32' 'busybox-binsh=1.37.0-r32' 'ssl_client=1.37.0-r32' 'libcrypto3=3.5.10-r0' 'libssl3=3.5.10-r0'
# Use the upstream unprivileged launcher, not the root entrypoint.
# https://docs.clamav.net/manual/Installing/Docker.html#running-clamd-using-non-root-user-using-user-and-entrypoint
USER clamav
RUN test -x /init-unprivileged && test -w /var/lib/clamav
ENTRYPOINT ["/init-unprivileged"]
