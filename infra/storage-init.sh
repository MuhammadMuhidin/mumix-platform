#!/bin/sh
set -eu
umask 077
export NO_PROXY=minio,localhost,127.0.0.1 no_proxy=minio,localhost,127.0.0.1
attempt=0
until mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; do
 attempt=$((attempt+1))
 [ "$attempt" -lt 45 ] || exit 1
 sleep 1
done
mc mb --ignore-existing "local/$STORAGE_BUCKET"
mc anonymous set none "local/$STORAGE_BUCKET"
case "$STORAGE_BUCKET" in *[!a-z0-9-]*|'') exit 2;; esac
cat >/tmp/quarantine.json <<EOF
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:PutObject"],"Resource":["arn:aws:s3:::$STORAGE_BUCKET/*/quarantine/*"]},{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject"],"Resource":["arn:aws:s3:::$STORAGE_BUCKET/*/receipts/*","arn:aws:s3:::$STORAGE_BUCKET/*/proofs/*"]}]}
EOF
mc admin policy create local cash-quarantine /tmp/quarantine.json
mc admin user add local "$STORAGE_ACCESS_KEY" "$STORAGE_SECRET_KEY" >/dev/null
mc admin policy attach local cash-quarantine --user "$STORAGE_ACCESS_KEY" >/dev/null
