FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public
# PDFKit resolves these font files at runtime; retain them explicitly even if tracing changes.
RUN mkdir -p .next/standalone/node_modules/@fontsource/noto-sans/files && \
    cp node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff node_modules/@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff .next/standalone/node_modules/@fontsource/noto-sans/files/
# Test actual PDF rendering against the production dependency tree, not the full dev node_modules.
RUN mkdir -p .next/standalone/.pdf-smoke/src/server .next/standalone/.pdf-smoke/tests && \
    cp src/server/pdf-document.mjs src/server/xlsx.mjs .next/standalone/.pdf-smoke/src/server/ && \
    cp tests/pdf-document.test.mjs .next/standalone/.pdf-smoke/tests/ && \
    (cd .next/standalone && node --test .pdf-smoke/tests/pdf-document.test.mjs) && \
    rm -rf .next/standalone/.pdf-smoke
# Keep the Wolfi OpenSSL 3 ABI and the same pinned Node toolchain as the build.
FROM docker.io/chainguard/wolfi-base:latest@sha256:08fde33c72c0d405d41a7176291e445d12572ce9adc8fe494aa0be6e92f826a5 AS operator
USER root
COPY --from=base /usr/local/bin/node /usr/bin/node
RUN apk add --no-cache libssl3 libcrypto3 libstdc++ \
    && test "$(node --version)" = v24.24.0 \
    && test -s /usr/lib/libssl.so.3 \
    && mkdir -p /tmp && chmod 1777 /tmp
WORKDIR /app
ARG PRODUCT_REVISION
LABEL org.opencontainers.image.revision=$PRODUCT_REVISION
COPY package.json package-lock.json ./
# Mount the installer read-only for this layer. Operators only execute Node.
RUN --mount=type=bind,from=base,source=/usr/local/lib/node_modules/npm,target=/opt/npm \
    --mount=type=cache,target=/root/.npm node /opt/npm/bin/npm-cli.js ci
RUN --network=none test ! -e /opt/npm/bin/npm-cli.js && ! command -v npm
COPY db db
COPY scripts scripts
COPY src src
COPY tests tests
ENV HOME=/tmp
USER 65532:65532
RUN --network=none node --input-type=module -e 'import argon2 from "argon2"; import sharp from "sharp"; const p="synthetic-build-probe"; if (!await argon2.verify(await argon2.hash(p),p)) throw Error("argon2"); await sharp({create:{width:1,height:1,channels:3,background:"white"}}).webp().toBuffer()'
ENTRYPOINT ["node"]
CMD ["scripts/migrate.mjs"]
FROM cgr.dev/chainguard/glibc-dynamic@sha256:b5a44dcc898ff8303843118ace1c0ff7be53b260915e3fae8a38112528de4c22 AS runtime
ARG PRODUCT_REVISION
LABEL org.opencontainers.image.revision=$PRODUCT_REVISION
COPY --from=build /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
USER 65532:65532
RUN --network=none ["/usr/local/bin/node","-e","if(typeof require('nodemailer').createTransport!=='function') process.exit(1)"]
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/node","server.js"]
