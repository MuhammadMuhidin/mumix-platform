#!/bin/sh
set -eu
umask 077
export NO_PROXY=minio no_proxy=minio
mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >&2
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cd "$dir"
case "$1" in
  dump)
    mkdir objects
    mc mirror --quiet "local/$STORAGE_BUCKET" objects >&2
    find objects -type f -exec sha256sum {} + > checksums
    tar cf - objects checksums
    ;;
  restore)
    tar xf -
    if [ -s checksums ]; then sha256sum -c checksums >/dev/null; fi
    mc mirror --quiet objects "local/$STORAGE_BUCKET" >&2
    # Read the restored bytes back through the S3 API.
    mkdir reread
    mc mirror --quiet "local/$STORAGE_BUCKET" reread >&2
    mv objects original
    mv reread objects
    if [ -s checksums ]; then sha256sum -c checksums >/dev/null; fi
    ;;
  *) exit 2 ;;
esac
