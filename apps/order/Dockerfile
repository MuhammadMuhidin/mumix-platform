FROM cgr.dev/chainguard/node:latest AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
FROM base AS dependencies
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci

FROM dependencies AS operator
COPY prisma ./prisma
COPY scripts/admin.mjs ./scripts/admin.mjs
USER node
CMD ["node_modules/.bin/prisma","migrate","deploy"]

FROM dependencies AS build
COPY src ./src
COPY scripts/bundle-static.mjs ./scripts/bundle-static.mjs
COPY next.config.ts tsconfig.json ./
RUN npm run build

FROM cgr.dev/chainguard/node:latest AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s CMD ["/usr/bin/node","-e","fetch('http://127.0.0.1:3000/api/health/ready').then(r=>{if(!r.ok)console.error('Order readiness HTTP '+r.status);process.exit(r.ok?0:1)}).catch(()=>{console.error('Order readiness request failed');process.exit(1)})"]
ENTRYPOINT ["/usr/bin/node"]
CMD ["server.js"]