#!/bin/sh
set -eu

# This script is read inside the container, never interpolated by Compose.
: "${REDIS_PASSWORD:?Redis password must not be empty}"

case "${1:-}" in
  persistent)
    # Re-enter the official image entrypoint so Redis keeps its normal
    # data-directory ownership setup and non-root runtime user.
    exec docker-entrypoint.sh redis-server --appendonly yes --maxmemory-policy noeviction --requirepass "$REDIS_PASSWORD"
    ;;
  cache)
    exec docker-entrypoint.sh redis-server --maxmemory 128mb --maxmemory-policy noeviction --requirepass "$REDIS_PASSWORD"
    ;;
  health)
    # Check both sides of the auth boundary; an open Redis is not healthy.
    unset REDISCLI_AUTH
    if redis-cli -e ping >/dev/null 2>&1; then
      exit 1
    fi
    test "$(REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --raw -e ping)" = PONG
    ;;
  *)
    exit 2
    ;;
esac
