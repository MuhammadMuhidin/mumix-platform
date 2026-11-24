FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV CI=true
RUN npm install --global pnpm@11.25.0

FROM base AS orders
COPY order-service/package.json order-service/pnpm-lock.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
COPY order-service/ ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm build && pnpm prune --prod --ignore-scripts --store-dir /pnpm/store

FROM base AS invitations
COPY invitation-service/package.json invitation-service/pnpm-lock.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
COPY invitation-service/ ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm build && pnpm prune --prod --ignore-scripts --store-dir /pnpm/store

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=orders --chown=node:node /app/node_modules ./orders/node_modules
COPY --from=orders --chown=node:node /app/dist ./orders/dist
COPY --from=invitations --chown=node:node /app/node_modules ./invitations/node_modules
COPY --from=invitations --chown=node:node /app/dist ./invitations/dist
COPY --chown=node:node backend/start.cjs ./
USER node
EXPOSE 4002 4003
CMD ["node", "start.cjs"]
