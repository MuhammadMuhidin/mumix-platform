# Keep the reviewed ClamAV base and patch the Alpine packages flagged by CI 205.
FROM clamav/clamav:stable@sha256:64e30c0bf976198024deb3dc6d5cfe2485fb969c0f73549ba0fdb364b9469614
USER root
RUN apk add --no-cache --upgrade \
    'busybox>=1.37.0-r32' \
    'busybox-binsh>=1.37.0-r32' \
    'ssl_client>=1.37.0-r32' \
    'libcrypto3>=3.5.10-r0' \
    'libssl3>=3.5.10-r0'
# Official unprivileged entrypoint preserves signature updates and clamd.
RUN test -x /init-unprivileged && id clamav && chown -R clamav:clamav /var/lib/clamav
RUN test -f /etc/clamav/clamd.conf \
    && sed -i -E '/^[[:space:]#]*(StreamMaxLength|MaxFileSize|MaxScanSize|AlertExceedsMax|MaxThreads|MaxQueue|EnableShutdownCommand)[[:space:]]/d' /etc/clamav/clamd.conf \
    && printf '%s\n' 'StreamMaxLength 64M' 'MaxFileSize 64M' 'MaxScanSize 128M' 'AlertExceedsMax yes' 'MaxThreads 2' 'MaxQueue 8' 'EnableShutdownCommand no' >> /etc/clamav/clamd.conf
USER clamav
RUN test -r /etc/clamav/clamd.conf && test -w /var/lib/clamav && test -w /tmp
ENTRYPOINT ["/init-unprivileged"]
