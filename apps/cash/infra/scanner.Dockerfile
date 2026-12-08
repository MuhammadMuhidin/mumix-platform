# Keep the reviewed ClamAV base and patch the Alpine packages flagged by CI 205.
FROM clamav/clamav:stable@sha256:64e30c0bf976198024deb3dc6d5cfe2485fb969c0f73549ba0fdb364b9469614
RUN apk add --no-cache --upgrade \
    'busybox>=1.37.0-r32' \
    'busybox-binsh>=1.37.0-r32' \
    'ssl_client>=1.37.0-r32' \
    'libcrypto3>=3.5.10-r0' \
    'libssl3>=3.5.10-r0'
