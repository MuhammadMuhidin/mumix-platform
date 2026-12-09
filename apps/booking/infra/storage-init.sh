#!/bin/sh
set -eu
umask 077
: "${STORAGE_HOST:?missing STORAGE_HOST}"
export NO_PROXY="$STORAGE_HOST,localhost,127.0.0.1" no_proxy="$STORAGE_HOST,localhost,127.0.0.1"
attempt=0
until mc alias set local "http://$STORAGE_HOST:9000" booking-root "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; do
 attempt=$((attempt+1))
 [ "$attempt" -lt 60 ] || exit 1
 sleep 2
done
mc mb --ignore-existing local/booking-private
mc anonymous set none local/booking-private
cat >/tmp/booking-policy.json <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject"],"Resource":["arn:aws:s3:::booking-private/*/*.webp","arn:aws:s3:::booking-private/_health/ready"]}]}
JSON
mc admin policy create local booking-private /tmp/booking-policy.json
mc admin user add local booking-app "$STORAGE_PASSWORD" >/dev/null
mc admin policy attach local booking-private --user booking-app >/dev/null
