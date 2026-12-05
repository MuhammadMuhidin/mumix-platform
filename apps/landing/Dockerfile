FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=mumix-landing-npm,target=/root/.npm --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --no-audit --no-fund
FROM dependencies AS unit
RUN --mount=type=bind,target=/source \
    cp -R /source/astro.config.mjs /source/src /source/public /source/tests . && \
    node --test tests/media.test.mjs tests/navigation.test.mjs

FROM unit AS build
RUN npm run build && node --test tests/portal.test.mjs

FROM nginx:stable-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY nginx/nginx.conf /etc/nginx/nginx.conf
# Run without the root-only initialization scripts; all writable paths are in /tmp.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
CMD []
USER nginx
EXPOSE 80
