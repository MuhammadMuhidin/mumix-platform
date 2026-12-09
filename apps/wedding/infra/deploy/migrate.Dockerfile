FROM docker.io/chainguard/wolfi-base:latest@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd AS prepare
USER root
RUN apk add --no-cache nodejs-24 npm libssl3 libcrypto3 libstdc++ \
    && node --version | grep -E '^v24\.' \
    && test -s /usr/lib/libssl.so.3 && test -s /usr/lib/libcrypto.so.3
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
# Lifecycle scripts remain disabled. Fetch the pinned Prisma engine during build,
# while registry/CDN access is available, rather than on the isolated DB network.
RUN pnpm exec prisma generate \
    && pnpm exec prisma --version \
    && engine="$(find node_modules/.pnpm -type f -name 'schema-engine-*openssl-3.0.x' -print -quit)" \
    && test -n "$engine" && test -x "$engine" \
    && install -m 0755 "$engine" /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version
ENV PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine
COPY prisma ./prisma
# Reject an incomplete build context before it can report a no-op deployment.
RUN test -n "$(find /app/prisma/migrations -mindepth 2 -maxdepth 2 -name migration.sql -type f -print -quit)"
# Match the Cash/Booking Wolfi operator ABI; do not ship npm/pnpm or build tooling.
FROM docker.io/chainguard/wolfi-base:latest@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd
USER root
RUN apk add --no-cache nodejs-24 libssl3 libcrypto3 libstdc++ \
    && test -s /usr/lib/libssl.so.3 && test -s /usr/lib/libcrypto.so.3 \
    && mkdir -p /tmp && chmod 1777 /tmp
WORKDIR /app
COPY --from=prepare /app /app
COPY --from=prepare /usr/local/bin/prisma-schema-engine /usr/local/bin/prisma-schema-engine
ENV PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine HOME=/tmp CI=true
USER 65532:65532
RUN --network=none test "$(id -u)" = 65532 \
    && test -w /tmp && test ! -w /app/node_modules \
    && test ! -w /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version \
    && ./node_modules/.bin/prisma --version \
    && ./node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > /tmp/wedding-schema-check.sql \
    && test -s /tmp/wedding-schema-check.sql && rm /tmp/wedding-schema-check.sql
ENTRYPOINT ["sh", "-ec", "./node_modules/.bin/prisma migrate deploy --config /app/prisma.config.ts && ./node_modules/.bin/prisma migrate status --config /app/prisma.config.ts"]
