FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV CI=true
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm build && pnpm prune --prod --ignore-scripts --store-dir /pnpm/store

FROM node:24-bookworm-slim
ENV NODE_ENV=production
ENV PORT=4001
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 4001
CMD ["node", "dist/server.js"]
