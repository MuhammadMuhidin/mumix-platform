# Match the verified Cash and Booking Node 24 build/runtime split.
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
FROM base AS dependencies
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci

# Match Cash's public Wolfi Node 24 operator and explicit OpenSSL 3 ABI.
FROM docker.io/chainguard/wolfi-base:latest@sha256:08fde33c72c0d405d41a7176291e445d12572ce9adc8fe494aa0be6e92f826a5 AS operator
USER root
COPY --from=base /usr/local/bin/node /usr/bin/node
RUN apk add --no-cache libssl3 libcrypto3 libstdc++ \
    && test "$(node --version)" = v24.24.0 \
    && test -x /usr/bin/node \
    && test -s /usr/lib/libssl.so.3 \
    && test -s /usr/lib/libcrypto.so.3 \
    && mkdir -p /tmp && chmod 1777 /tmp
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# Mount the installer read-only for this layer. Operators only execute Node.
RUN --mount=type=bind,from=base,source=/usr/local/lib/node_modules/npm,target=/opt/npm \
    --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; node /opt/npm/bin/npm-cli.js ci
RUN --network=none test ! -e /opt/npm/bin/npm-cli.js && ! command -v npm
COPY scripts/admin.mjs ./scripts/admin.mjs
COPY src/shared/platform-security.mjs ./src/shared/platform-security.mjs
# Install the platform-matched Prisma engine before entering the isolated DB network.
RUN node_modules/.bin/prisma --version \
    && engine="$(find node_modules/@prisma/engines -type f -name 'schema-engine-*openssl-3.0.x' -print -quit)" \
    && test -n "$engine" \
    && mkdir -p /usr/local/bin \
    && install -m 0755 "$engine" /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version \
    && if ! grep -Eq '^[^:]+:[^:]*:65532:' /etc/passwd; then adduser -D -H -u 65532 -s /bin/sh orderoperator; fi
ENV PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine HOME=/tmp
USER 65532:65532
RUN --network=none test -w /tmp \
    && test ! -w /usr/local/bin/prisma-schema-engine \
    && test ! -w node_modules/@prisma/engines \
    && node_modules/.bin/prisma --version \
    && node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > /tmp/order-schema-check.sql \
    && test -s /tmp/order-schema-check.sql && rm /tmp/order-schema-check.sql \
    && node --input-type=module -e 'import argon2 from "argon2"; const p="synthetic-build-probe"; if (!await argon2.verify(await argon2.hash(p),p)) throw Error("argon2")'
# Operator commands are Node script paths, not a second Node executable.
ENTRYPOINT ["/usr/bin/node"]
CMD ["node_modules/.bin/prisma","migrate","deploy"]

FROM dependencies AS build
COPY src ./src
COPY public ./public
COPY scripts/bundle-static.mjs ./scripts/bundle-static.mjs
COPY next.config.ts tsconfig.json ./
RUN npm run build

FROM cgr.dev/chainguard/glibc-dynamic@sha256:b5a44dcc898ff8303843118ace1c0ff7be53b260915e3fae8a38112528de4c22 AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
# Keep the existing executable path used by Compose and the production operator.
COPY --from=build /usr/local/bin/node /usr/bin/node
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
USER 65532:65532
RUN --network=none ["/usr/bin/node", "-e", "if(process.versions.node.split('.')[0] !== '24' || process.getuid() !== 65532 || typeof require('nodemailer').createTransport !== 'function') process.exit(1)"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s CMD ["/usr/bin/node","-e","fetch('http://127.0.0.1:3000/api/health/ready').then(r=>{if(!r.ok)console.error('Order readiness HTTP '+r.status);process.exit(r.ok?0:1)}).catch(()=>{console.error('Order readiness request failed');process.exit(1)})"]
ENTRYPOINT ["/usr/bin/node"]
CMD ["server.js"]
