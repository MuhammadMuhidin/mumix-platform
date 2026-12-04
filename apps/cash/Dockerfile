FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
FROM base AS dependencies
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci

FROM base AS operator
COPY infra/operator/package*.json ./
# Prisma's native migration engine needs OpenSSL 3 on Debian Bookworm.
RUN --mount=type=secret,id=build_ca,mode=0444 \
    ca=/etc/ssl/certs/ca-certificates.crt; \
    if [ -f /run/secrets/build_ca ]; then ca=/run/secrets/build_ca; sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources; fi; \
    apt-get -o "Acquire::https::CaInfo=$ca" update && \
    apt-get -o "Acquire::https::CaInfo=$ca" install -y --no-install-recommends openssl ca-certificates && \
    rm -rf /var/lib/apt/lists/*
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci
RUN --mount=type=bind,target=/source \
    cp -R /source/prisma /source/prisma.config.ts /app/ && mkdir -p infra scripts src/modules/auth && \
    cp /source/infra/migrations.sha256 infra/ && cp /source/scripts/admin.ts scripts/ && \
    cp /source/src/modules/auth/secrets.ts src/modules/auth/ && sha256sum -c infra/migrations.sha256 && chmod -R a+rX prisma scripts src infra prisma.config.ts package.json
# Production operations invoke the locked Prisma/tsx binaries directly.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
USER node
RUN --network=none test ! -e /usr/local/lib/node_modules/npm \
    && sha256sum -c infra/migrations.sha256 \
    && node_modules/.bin/prisma --version \
    && node_modules/.bin/tsx --version
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS build
RUN --mount=type=bind,from=dependencies,source=/app/node_modules,target=/app/node_modules \
    --mount=type=bind,target=/source \
    cp -R /source/src /source/scripts /source/prisma /source/*.json /source/*.ts /app/ && npm run build

FROM cgr.dev/chainguard/glibc-dynamic@sha256:a96ba3c8d5ffc646e1092c03d72000b5e2ccd9f6cda695d6342a0e31ce4d52ee AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/node"]
CMD ["server.js"]
