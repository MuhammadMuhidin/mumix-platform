FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml ./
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
# Production migrations use the official image's unprivileged node account.
# Keep the application, migration files and preinstalled engine root-owned.
ENV HOME=/home/node
USER node
# Exercise the same Prisma executable and permissions used in production, without egress.
RUN --network=none test "$(id -u)" != 0 \
    && test -w /tmp \
    && test ! -w /app \
    && test ! -w /app/node_modules \
    && test ! -w /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version \
    && ./node_modules/.bin/prisma --version \
    && ./node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > /dev/null
ENTRYPOINT ["sh", "-ec", "./node_modules/.bin/prisma migrate deploy --config /app/prisma.config.ts && ./node_modules/.bin/prisma migrate status --config /app/prisma.config.ts"]
