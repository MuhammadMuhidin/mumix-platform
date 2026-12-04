FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

FROM build AS dependencies
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm prune --prod --ignore-scripts

FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -r /var/lib/apt/lists/*
ENV NODE_ENV=production
ENV PORT=4004
WORKDIR /app
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 4004
CMD ["node", "dist/server.js"]
