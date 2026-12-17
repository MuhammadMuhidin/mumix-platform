# The published Chainguard index is pinned, not the moving latest tag.
FROM docker.io/chainguard/minio:latest@sha256:3614fc2e165a6ac257b6481a0ce244522e3caeff331dae97ce80620cf1720486
USER root
# Cash uses mc for provisioning, backup/restore and readiness. Fail the build if absent.
RUN command -v mc && mc --version && minio --version \
    && mkdir -p /data /home/nonroot/.mc /init \
    && chown -R 65532:65532 /data /home/nonroot
COPY --chmod=0555 storage-init.sh /init/setup.sh
ENV HOME=/home/nonroot
USER 65532:65532
