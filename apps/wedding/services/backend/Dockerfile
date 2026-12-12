FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN npm install --global pnpm@11.25.0

FROM base AS auth
COPY auth-service/package.json auth-service/pnpm-lock.yaml auth-service/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY auth-service/prisma.config.ts ./
COPY auth-service/prisma/schema.prisma ./prisma/schema.prisma
RUN pnpm generate
COPY auth-service/ ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm exec tsc -p tsconfig.build.json && pnpm exec tsc-alias -p tsconfig.build.json && pnpm prune --prod --ignore-scripts

FROM base AS web
ENV NEXT_TELEMETRY_DISABLED=1
COPY web-frontend/package.json web-frontend/pnpm-lock.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY web-frontend/ ./
RUN --mount=type=cache,id=wedding-next-cache,target=/app/.next/cache,sharing=locked pnpm build

FROM base AS orders
COPY order-service/package.json order-service/pnpm-lock.yaml order-service/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY order-service/prisma.config.ts ./
COPY order-service/prisma/schema.prisma ./prisma/schema.prisma
RUN pnpm generate
COPY order-service/ ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm exec tsc -p tsconfig.build.json && pnpm exec tsc-alias -p tsconfig.build.json && pnpm prune --prod --ignore-scripts

FROM base AS invitations
COPY invitation-service/package.json invitation-service/pnpm-lock.yaml invitation-service/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY invitation-service/prisma.config.ts ./
COPY invitation-service/prisma/schema.prisma ./prisma/schema.prisma
RUN pnpm generate
COPY invitation-service/ ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm exec tsc -p tsconfig.build.json && pnpm exec tsc-alias -p tsconfig.build.json && pnpm prune --prod --ignore-scripts

FROM base AS media
COPY media-service/package.json media-service/pnpm-lock.yaml media-service/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY media-service/prisma.config.ts ./
COPY media-service/prisma/schema.prisma ./prisma/schema.prisma
RUN pnpm generate
COPY media-service/ ./
RUN --mount=type=cache,id=wedding-pnpm-v11,target=/pnpm/store \
    pnpm exec tsc -p tsconfig.build.json && pnpm exec tsc-alias -p tsconfig.build.json && pnpm prune --prod --ignore-scripts

FROM docker.io/chainguard/wolfi-base:latest@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd AS worker
USER root
RUN apk add --no-cache nodejs-24 ffmpeg-7 libssl3 libcrypto3 libstdc++ \
    && node --version | grep -E '^v24\.' \
    && test -s /usr/lib/libssl.so.3 \
    && command -v ffprobe && command -v ffmpeg \
    && mkdir -p /tmp && chmod 1777 /tmp
WORKDIR /app
ENV NODE_ENV=production
COPY --from=media --chown=65532:65532 /app/node_modules ./media/node_modules
COPY --from=media --chown=65532:65532 /app/dist ./media/dist
ENV HOME=/tmp
USER 65532:65532
RUN --network=none cd /app/media \
    && node -e 'require("sharp")({create:{width:1,height:1,channels:3,background:"white"}}).webp().toBuffer().catch(e=>{console.error(e);process.exitCode=1})' \
    && ffmpeg -nostdin -v error -f lavfi -i color=blue:size=32x32:rate=10:duration=0.2 -f lavfi -i sine=frequency=1000:duration=0.2 -c:v libx264 -c:a aac -threads 1 /tmp/wedding-codec-probe.mp4 \
    && ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of csv=p=0 /tmp/wedding-codec-probe.mp4 | grep -Fx h264 \
    && ffmpeg -nostdin -v error -f lavfi -i sine=frequency=1000:duration=0.2 -ac 2 -ar 44100 -c:a libmp3lame -b:a 128k -threads 1 /tmp/wedding-codec-probe.mp3 \
    && ffprobe -v error -protocol_whitelist file -f mp3 -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 /tmp/wedding-codec-probe.mp3 | grep -Fx mp3 \
    && ffmpeg -nostdin -v error -xerror -protocol_whitelist file -f mp3 -i /tmp/wedding-codec-probe.mp3 -ac 2 -ar 44100 -c:a pcm_s16le -f s16le /tmp/wedding-codec-probe.pcm \
    && test -s /tmp/wedding-codec-probe.pcm \
    && ffmpeg -nostdin -v error -xerror -protocol_whitelist file -f s16le -ar 44100 -ac 2 -i /tmp/wedding-codec-probe.pcm -c:a libmp3lame -b:a 128k -threads 1 /tmp/wedding-codec-output.mp3 \
    && ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 /tmp/wedding-codec-output.mp3 | grep -Fx mp3 \
    && rm /tmp/wedding-codec-probe.mp4 /tmp/wedding-codec-probe.mp3 /tmp/wedding-codec-probe.pcm /tmp/wedding-codec-output.mp3
WORKDIR /app/media
EXPOSE 4005
ENTRYPOINT []
CMD ["node", "dist/worker/server.js"]

FROM worker AS frontend
WORKDIR /app/auth
COPY --from=auth --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=auth --chown=65532:65532 /app/dist ./dist
RUN --network=none node -e 'require("argon2");require("nodemailer").createTransport'
WORKDIR /app
COPY --from=orders --chown=65532:65532 /app/node_modules ./orders/node_modules
COPY --from=orders --chown=65532:65532 /app/dist ./orders/dist
COPY --from=invitations --chown=65532:65532 /app/node_modules ./invitations/node_modules
COPY --from=invitations --chown=65532:65532 /app/dist ./invitations/dist
COPY --from=web --chown=65532:65532 /app/.next/standalone ./web
COPY --from=web --chown=65532:65532 /app/.next/static ./web/.next/static
COPY --from=web --chown=65532:65532 /app/public ./web/public
COPY --chown=65532:65532 backend/start.cjs ./
ENV NEXT_TELEMETRY_DISABLED=1 PORT=3000
EXPOSE 3000
CMD ["node", "start.cjs"]
