FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci

FROM dependencies AS operator
COPY prisma/migrations ./prisma/migrations
COPY infra/migrations.sha256 ./infra/migrations.sha256
RUN sha256sum -c infra/migrations.sha256
COPY scripts/admin.ts ./scripts/admin.ts
COPY src/modules/auth/secrets.ts ./src/modules/auth/secrets.ts
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM dependencies AS build
COPY next.config.ts tsconfig.json next-env.d.ts ./
COPY scripts/bundle-static.mjs ./scripts/bundle-static.mjs
COPY src ./src
RUN npm run build

FROM cgr.dev/chainguard/glibc-dynamic@sha256:a96ba3c8d5ffc646e1092c03d72000b5e2ccd9f6cda695d6342a0e31ce4d52ee AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/node"]
CMD ["server.js"]
