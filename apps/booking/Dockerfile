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
FROM deps AS operator
ARG BOOKING_REVISION
LABEL org.opencontainers.image.revision=$BOOKING_REVISION
COPY db db
COPY scripts scripts
COPY src src
COPY tests tests
# The operator and its integration tests run through Node, not global npm.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
USER node
RUN --network=none test ! -e /usr/local/lib/node_modules/npm \
    && node --check scripts/migrate.mjs \
    && node --check scripts/admin.mjs \
    && node --input-type=module -e "import pg from 'pg'; if (typeof pg.Pool !== 'function') process.exit(1)"
ENTRYPOINT ["node"]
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
