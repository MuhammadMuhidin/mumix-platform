FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
FROM base AS dependencies
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci

# Use the same public Wolfi base as Cash PostgreSQL. Install the explicit
# Node 24 and OpenSSL 3 dependencies needed by Prisma's native schema engine.
FROM docker.io/chainguard/wolfi-base:latest@sha256:08fde33c72c0d405d41a7176291e445d12572ce9adc8fe494aa0be6e92f826a5 AS operator
USER root
# Prisma needs the OpenSSL 3 shared-library ABI, not the OpenSSL CLI.
# The unversioned openssl package now resolves to OpenSSL 4 (CI 213).
COPY --from=base /usr/local/bin/node /usr/bin/node
RUN apk add --no-cache libssl3 libcrypto3 libstdc++ \
    && test "$(node --version)" = v24.24.0 \
    && test -s /usr/lib/libssl.so.3 \
    && test -s /usr/lib/libcrypto.so.3 \
    && apk info -v | grep -E '^(openssl-3\.[0-9]+-lib(ssl|crypto)|libssl3|libcrypto3)-'
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY infra/operator/package*.json ./
# Mount the installer read-only for this layer. Operators only execute Node.
RUN --mount=type=bind,from=base,source=/usr/local/lib/node_modules/npm,target=/opt/npm \
    --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; node /opt/npm/bin/npm-cli.js ci
RUN --network=none test ! -e /opt/npm/bin/npm-cli.js && ! command -v npm
RUN --mount=type=bind,target=/source \
    cp -R /source/prisma /source/prisma.config.ts /app/ && mkdir -p infra scripts src/modules/auth src/shared && \
    cp /source/infra/migrations.sha256 infra/ && cp /source/scripts/admin.ts scripts/ && \
    cp /source/src/modules/auth/secrets.ts src/modules/auth/ && \
    cp /source/src/shared/platform-security.mjs src/shared/ && sha256sum -c infra/migrations.sha256 && chmod -R a+rX prisma scripts src infra prisma.config.ts package.json
# Resolve the matching engine at build time; do not fetch or write engines
# at runtime on the isolated database network. Keep node_modules root-owned.
RUN node_modules/.bin/prisma --version \
    && engine="$(find node_modules/@prisma/engines -type f -name 'schema-engine-*openssl-3.0.x' -print -quit)" \
    && test -n "$engine" \
    && mkdir -p /usr/local/bin /tmp \
    && chmod 1777 /tmp \
    && install -m 0755 "$engine" /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version \
    && if ! grep -Eq '^[^:]+:[^:]*:65532:' /etc/passwd; then adduser -D -H -u 65532 -s /bin/sh cashoperator; fi
ENV PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine HOME=/tmp
# The operator is invoked with Prisma, tsx and cat by infra/ops.py.
ENTRYPOINT []
USER 65532:65532
# Exercise the exact production engine, CLI, native password hashing and tsx
# as the final non-root user, with no internet and no package writes.
RUN --network=none test -w /tmp \
    && test ! -w /usr/local/bin/prisma-schema-engine \
    && /usr/local/bin/prisma-schema-engine --version \
    && node_modules/.bin/prisma --version \
    && node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > /tmp/cash-schema-check.sql \
    && test -s /tmp/cash-schema-check.sql \
    && rm /tmp/cash-schema-check.sql \
    && node_modules/.bin/tsx --version \
    && node -e 'const a=require("argon2"); (async()=>{const h=await a.hash("synthetic-build-probe");if(!await a.verify(h,"synthetic-build-probe"))process.exitCode=1})().catch(()=>{process.exitCode=1})' \
    && node_modules/.bin/tsx -e 'import { hashPassword, passwordMatches } from "./src/modules/auth/secrets"; const p="synthetic-build-probe"; (async()=>{const h=await hashPassword(p); if(!await passwordMatches(h,p) || await passwordMatches(h,"wrong") || await passwordMatches(null,p)) throw Error("auth verifier")})().catch(()=>{process.exitCode=1})' \
    && (status=0; output="$(node_modules/.bin/tsx scripts/admin.ts 2>&1)" || status=$?; test "$status" -eq 1 && test "$output" = "Operasi admin gagal. Periksa input, hak operator, dan keadaan akun.") \
    && test ! -w node_modules/@prisma/engines
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS build
RUN --mount=type=bind,from=dependencies,source=/app/node_modules,target=/app/node_modules \
    --mount=type=bind,target=/source \
    cp -R /source/src /source/scripts /source/prisma /source/public /source/*.json /source/*.ts /app/ && npm run build

FROM cgr.dev/chainguard/glibc-dynamic@sha256:b5a44dcc898ff8303843118ace1c0ff7be53b260915e3fae8a38112528de4c22 AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
USER 65532:65532
RUN --network=none ["/usr/local/bin/node","-e","if(typeof require('nodemailer').createTransport!=='function') process.exit(1)"]
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/node"]
CMD ["server.js"]
