FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=mumix-landing-npm,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --no-audit --no-fund
RUN --mount=type=bind,target=/source \
    cp -R /source/astro.config.mjs /source/src /source/public /source/tests . && \
    npm run build && npm test

FROM nginx:stable-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3
RUN --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export SSL_CERT_FILE=/run/secrets/build_ca; fi; \
    apk upgrade --no-cache \
    && sed -i -e '/^user[[:space:]]/d' \
        -e 's@^pid[[:space:]].*;@pid /tmp/nginx.pid;@' \
        -e 's@^worker_processes[[:space:]].*;@worker_processes 1;@' /etc/nginx/nginx.conf \
    && chown nginx:nginx /var/cache/nginx
COPY --chmod=0644 nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
USER nginx
EXPOSE 80
