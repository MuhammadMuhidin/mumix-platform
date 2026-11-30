#!/bin/sh
set -eu
umask 077
export NO_PROXY="${STORAGE_HOST:?},localhost,127.0.0.1" no_proxy="$STORAGE_HOST,localhost,127.0.0.1"
attempt=0
until mc alias set local "http://$STORAGE_HOST:9000" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; do
 attempt=$((attempt+1))
 [ "$attempt" -lt 45 ] || exit 1
 sleep 1
done
case "$STORAGE_BUCKET" in *[!a-z0-9-]*|'') exit 2;; esac
mc mb --ignore-existing "local/$STORAGE_BUCKET"
mc anonymous set none "local/$STORAGE_BUCKET"
cat >/tmp/order-policy.json <<EOF
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],"Resource":["arn:aws:s3:::$STORAGE_BUCKET/*/menu/*","arn:aws:s3:::$STORAGE_BUCKET/_health/*"]}]}
EOF
mc admin policy create local order-menu /tmp/order-policy.json
mc admin user add local "$STORAGE_ACCESS_KEY" "$STORAGE_SECRET_KEY" >/dev/null
mc admin policy attach local order-menu --user "$STORAGE_ACCESS_KEY" >/dev/null

# Check actual app credentials, then leave a stable read-only readiness marker.
mc alias set app "http://$STORAGE_HOST:9000" "$STORAGE_ACCESS_KEY" "$STORAGE_SECRET_KEY" >/dev/null
printf '%s' order-storage-ready | mc pipe "app/$STORAGE_BUCKET/_health/ready" >/dev/null
[ "$(mc cat "app/$STORAGE_BUCKET/_health/ready")" = order-storage-ready ]
printf '%s' storage-write-test | mc pipe "app/$STORAGE_BUCKET/_health/probe" >/dev/null
[ "$(mc cat "app/$STORAGE_BUCKET/_health/probe")" = storage-write-test ]
mc rm "app/$STORAGE_BUCKET/_health/probe" >/dev/null
