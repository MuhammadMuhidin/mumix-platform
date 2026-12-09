#!/bin/sh
set -eu

: "${MINIO_ROOT_USER:?missing MINIO_ROOT_USER}"
: "${MINIO_ROOT_PASSWORD:?missing MINIO_ROOT_PASSWORD}"
: "${MINIO_APP_USER:?missing MINIO_APP_USER}"
: "${MINIO_APP_PASSWORD:?missing MINIO_APP_PASSWORD}"

umask 077
export NO_PROXY=minio,localhost,127.0.0.1 no_proxy=minio,localhost,127.0.0.1
export MC_CONFIG_DIR="$(mktemp -d)"
trap 'rm -rf -- "$MC_CONFIG_DIR"' EXIT
mc alias set provision http://wedding-minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mc mb --ignore-existing provision/wedding-media
mc anonymous set none provision/wedding-media
mc admin policy create provision wedding-media-runtime /policy.json
mc admin user add provision "$MINIO_APP_USER" "$MINIO_APP_PASSWORD" >/dev/null
mc admin policy attach provision wedding-media-runtime --user "$MINIO_APP_USER"
