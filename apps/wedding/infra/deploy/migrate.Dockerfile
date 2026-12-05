FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS migration-source
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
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
    && engine="$(find node_modules/.pnpm -type f -name 'schema-engine-*' -executable -print -quit)" \
    && test -n "$engine" \
    && install -m 0755 "$engine" /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version
ENV PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine
COPY prisma ./prisma
# Reject an incomplete build context before it can report a no-op deployment.
RUN test -n "$(find /app/prisma/migrations -mindepth 2 -maxdepth 2 -name migration.sql -type f -print -quit)"
# Every migration image must pass a schema-engine smoke test without egress.
USER node
RUN --network=none /usr/local/bin/prisma-schema-engine --version \
    && pnpm exec prisma --version \
    && pnpm exec prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > /dev/null
ENTRYPOINT ["sh", "-ec", "./node_modules/.bin/prisma migrate deploy --config /app/prisma.config.ts && ./node_modules/.bin/prisma migrate status --config /app/prisma.config.ts"]

# Public Wolfi base and package versions verified by candidate CI 47477892090.
FROM cgr.dev/chainguard/wolfi-base@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd AS runtime
USER 0
RUN apk add --no-cache openssl-3.6-libcrypto=3.6.5-r7 openssl-3.6-libssl=3.6.5-r7 libstdc++=16.2.0-r5 libgcc=16.2.0-r5 zlib=1.4-r0
COPY --from=migration-source /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=migration-source --chown=65532:65532 /app /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
ENV CI=true PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine
COPY --from=migration-source /usr/local/bin/prisma-schema-engine /usr/local/bin/prisma-schema-engine
USER 65532:65532
RUN --network=none /usr/local/bin/prisma-schema-engine --version \
    && node_modules/.bin/prisma --version \
    && node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > /dev/null
ENTRYPOINT ["sh", "-ec", "./node_modules/.bin/prisma migrate deploy --config /app/prisma.config.ts && ./node_modules/.bin/prisma migrate status --config /app/prisma.config.ts"]
