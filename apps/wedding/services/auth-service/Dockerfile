FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN pnpm generate
COPY . .
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm exec tsc -p tsconfig.build.json && pnpm exec tsc-alias -p tsconfig.build.json && pnpm prune --prod --ignore-scripts

FROM cgr.dev/chainguard/glibc-dynamic@sha256:a96ba3c8d5ffc646e1092c03d72000b5e2ccd9f6cda695d6342a0e31ce4d52ee
COPY --from=build /usr/local/bin/node /usr/local/bin/node
ENV NODE_ENV=production
ENV PORT=4001
WORKDIR /app
COPY --from=build --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=build --chown=65532:65532 /app/dist ./dist
ENV HOME=/tmp PATH=/usr/local/bin:/usr/bin:/bin
USER 65532:65532
RUN ["/usr/local/bin/node","-e","const a=require('argon2'); (async()=>{const h=await a.hash('synthetic-build-probe');if(!await a.verify(h,'synthetic-build-probe'))process.exitCode=1})().catch(()=>{process.exitCode=1})"]
RUN --network=none ["/usr/local/bin/node","-e","if(typeof require('nodemailer').createTransport!=='function') process.exit(1)"]
EXPOSE 4001
ENTRYPOINT []
CMD ["node", "dist/server.js"]
