FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app
ENV CI=true
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
RUN npm install --global pnpm@11.25.0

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

# Candidate CI 47477892090 passed raw Trivy and the actual Wedding MP4 codec path.
FROM cgr.dev/chainguard/wolfi-base@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd
USER 0
RUN apk add --no-cache libstdc++=16.2.0-r5 libgcc=16.2.0-r5 zlib=1.4-r0 ffmpeg-7=7.1.6-r0
COPY --from=orders /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production
COPY --from=orders --chown=65532:65532 /app/node_modules ./orders/node_modules
COPY --from=orders --chown=65532:65532 /app/dist ./orders/dist
COPY --from=invitations --chown=65532:65532 /app/node_modules ./invitations/node_modules
COPY --from=invitations --chown=65532:65532 /app/dist ./invitations/dist
COPY --from=media --chown=65532:65532 /app/node_modules ./media/node_modules
COPY --from=media --chown=65532:65532 /app/dist ./media/dist
COPY --chown=65532:65532 backend/start.cjs ./
USER 65532:65532
# Exercise the production codec, including H.264, AAC and the input restrictions,
# before this image can become eligible for release.
RUN --network=none ffmpeg -nostdin -v error -f lavfi -i color=c=black:s=160x90:r=10 -f lavfi -i sine=frequency=1000 -t 1 -c:v libx264 -pix_fmt yuv420p -c:a aac /tmp/fixture.mp4 \
    && node -e "(async()=>{const fs=require('node:fs/promises');const c=require('/app/media/dist/shared/codecs.js');const b=await fs.readFile('/tmp/fixture.mp4');await c.validateUpload(b,'video/mp4');await fs.writeFile('/tmp/result.mp4',await c.renderVideo(b))})().catch(e=>{console.error(e);process.exit(1)})" \
    && test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 /tmp/result.mp4)" = 1280,720 \
    && test "$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 /tmp/result.mp4)" = aac \
    && rm -f /tmp/fixture.mp4 /tmp/result.mp4
EXPOSE 4002 4003 4004 4005
CMD ["node", "start.cjs"]
