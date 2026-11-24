FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV CI=true
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
COPY . .
RUN pnpm build

FROM build AS dependencies
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm prune --prod --ignore-scripts --store-dir /pnpm/store

FROM node:24-bookworm-slim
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
