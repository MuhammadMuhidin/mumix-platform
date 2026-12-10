# Only build the runner image during deploy/update, never during a workflow.
FROM node:24.22.3-bookworm-slim AS node
FROM ghcr.io/actions/actions-runner:2.338.2
USER root
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -sf ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -sf ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && apt-get update \
    && apt-get install -y --no-install-recommends python3 make ca-certificates libatomic1 \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-audit --no-fund pnpm@11.25.0 \
    && gpasswd -d runner sudo && gpasswd -d runner docker \
    && rm -f /usr/bin/sudo /usr/bin/sudoedit /usr/bin/docker /usr/local/lib/docker/cli-plugins/docker-buildx \
    && mv /home/runner /opt/runner-seed \
    && mkdir /home/runner && chown 1001:1001 /home/runner
COPY --chmod=0555 entrypoint.sh /usr/local/bin/mumix-runner
USER 1001:1001
WORKDIR /home/runner
ENV HOME=/home/runner RUNNER_TOOL_CACHE=/home/runner/_tool CI=true
ENTRYPOINT ["/usr/local/bin/mumix-runner"]
