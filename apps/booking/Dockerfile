FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/static
# PDFKit resolves these font files at runtime; retain them explicitly even if tracing changes.
RUN mkdir -p .next/standalone/node_modules/@fontsource/noto-sans/files && \
    cp node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff node_modules/@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff .next/standalone/node_modules/@fontsource/noto-sans/files/
# Test actual PDF rendering against the production dependency tree, not the full dev node_modules.
RUN mkdir -p .next/standalone/.pdf-smoke/src/server .next/standalone/.pdf-smoke/tests && \
    cp src/server/pdf-document.mjs .next/standalone/.pdf-smoke/src/server/ && \
    cp tests/pdf-document.test.mjs .next/standalone/.pdf-smoke/tests/ && \
    (cd .next/standalone && node --test .pdf-smoke/tests/pdf-document.test.mjs) && \
    rm -rf .next/standalone/.pdf-smoke
FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS operator-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

# Use the same pinned minimal glibc base as the application. Build tooling and
# the Debian package set remain in the dependency stage, not the operator image.
FROM cgr.dev/chainguard/glibc-dynamic@sha256:a96ba3c8d5ffc646e1092c03d72000b5e2ccd9f6cda695d6342a0e31ce4d52ee AS operator
ARG BOOKING_REVISION
LABEL org.opencontainers.image.revision=$BOOKING_REVISION
WORKDIR /app
COPY --from=operator-deps /usr/local/bin/node /usr/local/bin/node
COPY --from=operator-deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --chown=65532:65532 package.json ./
COPY --chown=65532:65532 db db
COPY --chown=65532:65532 scripts scripts
COPY --chown=65532:65532 src src
COPY --chown=65532:65532 tests/integration tests/integration
USER 65532:65532
RUN --network=none ["/usr/local/bin/node","--check","scripts/migrate.mjs"]
RUN --network=none ["/usr/local/bin/node","--check","scripts/admin.mjs"]
RUN --network=none ["/usr/local/bin/node","--input-type=module","-e","import pg from 'pg'; import argon2 from 'argon2'; import sharp from 'sharp'; import {existsSync} from 'node:fs'; if (typeof pg.Pool !== 'function' || existsSync('/usr/local/lib/node_modules/npm')) process.exit(1); const hash = await argon2.hash('booking-operator-smoke'); if (!await argon2.verify(hash, 'booking-operator-smoke')) process.exit(1); await sharp({create:{width:1,height:1,channels:3,background:'#000000'}}).png().toBuffer()"]
ENTRYPOINT ["/usr/local/bin/node"]
CMD ["scripts/migrate.mjs"]

FROM cgr.dev/chainguard/glibc-dynamic@sha256:a96ba3c8d5ffc646e1092c03d72000b5e2ccd9f6cda695d6342a0e31ce4d52ee AS runtime
ARG BOOKING_REVISION
LABEL org.opencontainers.image.revision=$BOOKING_REVISION
COPY --from=build /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/node","server.js"]
