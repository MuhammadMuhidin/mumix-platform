# Only build the runner image during deploy/update, never during a workflow.
FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS node
FROM ghcr.io/actions/actions-runner:2.338.2@sha256:6d0b2d80d80f143f77dcb676e50920100bbb547e39e883454d57f45ab8c31300
USER root
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -sf ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -sf ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && apt-get update \
    && apt-get install -y --no-install-recommends python3 make ca-certificates libatomic1 postgresql-client ffmpeg g++ pkg-config \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-audit --no-fund pnpm@11.25.0 \
    && test "$(id -u runner)" = 1001 \
    && for group in sudo docker; do if id -nG runner | tr ' ' '\n' | grep -Fxq "$group"; then gpasswd -d runner "$group" || exit 1; fi; done \
    && rm -f /usr/bin/sudo /usr/bin/sudoedit /usr/bin/docker /usr/local/lib/docker/cli-plugins/docker-buildx \
    && mv /home/runner /opt/runner-seed \
    && mkdir /home/runner && chown 1001:1001 /home/runner \
    && test "$(node --version)" = v24.22.3 && test "$(pnpm --version)" = 11.25.0
COPY --chmod=0555 entrypoint.sh /usr/local/bin/mumix-runner
USER 1001:1001
WORKDIR /home/runner
ENV HOME=/home/runner RUNNER_TOOL_CACHE=/home/runner/_tool CI=true MUMIX_CI_RUNNER=1
ENTRYPOINT ["/usr/local/bin/mumix-runner"]
