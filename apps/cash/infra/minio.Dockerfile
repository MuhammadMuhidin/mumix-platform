# The published Chainguard index is pinned, not the moving latest tag.
FROM docker.io/chainguard/minio:latest@sha256:b76ffa2ab2e8ce1e2616995370c6c512c8acca40643f3c4240be6b1a67ae504c
USER root
# Cash uses mc for provisioning, backup/restore and readiness. Fail the build if absent.
RUN command -v mc && mc --version && minio --version \
    && mkdir -p /data /home/nonroot/.mc /init \
    && chown -R 65532:65532 /data /home/nonroot
COPY --chmod=0555 storage-init.sh /init/setup.sh
ENV HOME=/home/nonroot
USER 65532:65532
