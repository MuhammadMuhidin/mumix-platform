# Build only when missing or the runner build context changes, never during a workflow.
# Use the same pinned Node base as the products; GHCR is not required.
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
USER root
# Debian 12 dependencies for the official GitHub runner (.NET and bundled Node).
# https://github.com/actions/runner/releases/tag/v2.338.2
RUN set -eux; \
    test "$(dpkg --print-architecture)" = amd64; \
    test "$(node --version)" = v24.24.0; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      ca-certificates curl git python3 make g++ pkg-config postgresql-client \
      libatomic1 libicu72 libkrb5-3 libssl3 liblttng-ust1 zlib1g \
      libasound2 libatk-bridge2.0-0 libatk1.0-0 libcairo2 libcups2 libdbus-1-3 \
      libdrm2 libexpat1 libgbm1 libglib2.0-0 libnspr4 libnss3 libpango-1.0-0 \
      libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 \
      libxfixes3 libxkbcommon0 libxrandr2; \
    rm -rf /var/lib/apt/lists/*; \
    groupadd --gid 1001 runner; \
    useradd --uid 1001 --gid 1001 --create-home --shell /bin/bash runner; \
    mkdir -p /opt/runner-seed; \
    curl --fail --silent --show-error --location --retry 3 --connect-timeout 20 --max-time 300 \
      --proto '=https' --proto-redir '=https' \
      https://github.com/actions/runner/releases/download/v2.338.2/actions-runner-linux-x64-2.338.2.tar.gz \
      -o /tmp/actions-runner.tar.gz; \
    echo 'baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40  /tmp/actions-runner.tar.gz' | sha256sum --check --strict; \
    tar --extract --gzip --file=/tmp/actions-runner.tar.gz --directory=/opt/runner-seed --no-same-owner --no-same-permissions; \
    rm -f /tmp/actions-runner.tar.gz; \
    chown -R 1001:1001 /opt/runner-seed; \
    test -x /opt/runner-seed/config.sh; \
    test -x /opt/runner-seed/run.sh; \
    test -x /opt/runner-seed/bin/Runner.Listener; \
    test ! -e /usr/bin/sudo; \
    test ! -e /usr/bin/docker
COPY --chmod=0555 entrypoint.sh /usr/local/bin/mumix-runner
USER 1001:1001
WORKDIR /home/runner
ENV HOME=/home/runner RUNNER_TOOL_CACHE=/home/runner/_tool CI=true MUMIX_CI_RUNNER=1
# Verify the actual extracted listener as non-root during the image build.
RUN --network=none set -eu; \
    test "$(id -u)" = 1001; \
    test "$(node --version)" = v24.24.0; \
    cd /opt/runner-seed; \
    test "$(./bin/Runner.Listener --version)" = 2.338.2; \
    rm -rf -- _diag
ARG MUMIX_CI_CONTEXT
LABEL org.mumix.ci.context=$MUMIX_CI_CONTEXT
ENTRYPOINT ["/usr/local/bin/mumix-runner"]
