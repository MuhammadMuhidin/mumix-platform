FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
FROM base AS dependencies
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci

# Use the same digest-pinned Wolfi Node image verified by Order CI 205.
FROM cgr.dev/chainguard/node:latest@sha256:b294512285f1dac39e1d3413a223dc9e01567d6832ea8a22193a2ac3b0d1e37f AS operator
USER root
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY infra/operator/package*.json ./
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci
RUN --mount=type=bind,target=/source \
    cp -R /source/prisma /source/prisma.config.ts /app/ && mkdir -p infra scripts src/modules/auth && \
    cp /source/infra/migrations.sha256 infra/ && cp /source/scripts/admin.ts scripts/ && \
    cp /source/src/modules/auth/secrets.ts src/modules/auth/ && sha256sum -c infra/migrations.sha256 && chmod -R a+rX prisma scripts src infra prisma.config.ts package.json
# The operator is invoked with Prisma, tsx and cat by infra/ops.py.
ENTRYPOINT []
USER node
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
