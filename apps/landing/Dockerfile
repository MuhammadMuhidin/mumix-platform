FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=mumix-landing-npm,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --no-audit --no-fund
USER node
# Static analysis tooling is locked separately and never shipped in runtime images.
FROM dependencies AS static-dependencies
USER root
COPY tooling/package.json tooling/package-lock.json ./tooling/
RUN --mount=type=cache,id=mumix-landing-npm,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --prefix tooling --no-audit --no-fund
FROM static-dependencies AS static-source
COPY --chown=node:node astro.config.mjs tsconfig.json ./
COPY --chown=node:node tooling/eslint.config.mjs ./tooling/
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
COPY --chown=node:node tests ./tests
RUN chown -R node:node /app
USER node
FROM static-source AS lint
RUN npm run lint
FROM lint AS typecheck
RUN npm run typecheck

FROM dependencies AS unit
USER root
RUN --mount=type=bind,target=/source \
    cp -R /source/astro.config.mjs /source/tsconfig.json /source/src /source/public /source/tests . && \
    chown -R node:node .
USER node
RUN node --test tests/navigation.test.mjs

FROM unit AS build
USER node
RUN npm run build && node --test tests/portal.test.mjs

FROM nginx:stable-alpine@sha256:f0727776f9401cbf050049551a438f4a5343b007220b14c9432af54a0bb9a849
# Keep the Alpine security floors even if the base ships older packages.
USER root
RUN --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export SSL_CERT_FILE=/run/secrets/build_ca; fi; \
    apk add --no-cache --upgrade \
    'busybox>=1.37.0-r33' \
    'busybox-binsh>=1.37.0-r33' \
    'ssl_client>=1.37.0-r33' \
    'libcrypto3>=3.5.10-r0' \
    'libssl3>=3.5.10-r0' \
    'libxml2>=2.13.9-r5'
COPY --chmod=0644 nginx/nginx.conf /etc/nginx/nginx.conf
COPY --chmod=0644 nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chmod=u=rwX,go=rX /app/dist/ /usr/share/nginx/html/
USER nginx
# Validate the real runtime configuration as the unprivileged user during Build.
RUN nginx -t
ARG MUMIX_REVISION=""
LABEL org.opencontainers.image.revision=$MUMIX_REVISION
EXPOSE 8080
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
