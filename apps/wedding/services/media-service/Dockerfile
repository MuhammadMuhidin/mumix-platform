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

FROM docker.io/chainguard/wolfi-base:latest@sha256:cc7d4006ee760d035bbfb8475cabbed324d2ee400bfce8972742a318608d31fd
USER root
RUN apk add --no-cache nodejs-24 ffmpeg-7 libssl3 libcrypto3 libstdc++ \
    && node --version | grep -E '^v24\.' \
    && test -s /usr/lib/libssl.so.3 \
    && command -v ffprobe && command -v ffmpeg \
    && mkdir -p /tmp && chmod 1777 /tmp
ENV NODE_ENV=production
ENV PORT=4004
WORKDIR /app
COPY --from=dependencies --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=build --chown=65532:65532 /app/dist ./dist
ENV HOME=/tmp
USER 65532:65532
RUN --network=none cd /app \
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
EXPOSE 4004
ENTRYPOINT []
CMD ["node", "dist/server.js"]
