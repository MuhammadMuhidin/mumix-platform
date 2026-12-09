# Reuse the exact Cash/Booking pinned MinIO image for storage and provisioning.
FROM docker.io/chainguard/minio:latest@sha256:b76ffa2ab2e8ce1e2616995370c6c512c8acca40643f3c4240be6b1a67ae504c
USER root
RUN command -v mc && mc --version && minio --version \
    && mkdir -p /data /home/nonroot/.mc \
    && chown -R 65532:65532 /data /home/nonroot
COPY --chmod=0555 provision.sh /usr/local/bin/provision.sh
COPY runtime-policy.json /policy.json
ENV HOME=/home/nonroot
USER 65532:65532
ENTRYPOINT ["minio"]
CMD ["server", "/data"]
