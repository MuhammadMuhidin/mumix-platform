FROM node:24-bookworm-slim
WORKDIR /app
ENV CI=true
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm exec prisma generate
ENTRYPOINT ["pnpm", "exec", "prisma", "migrate", "deploy"]
