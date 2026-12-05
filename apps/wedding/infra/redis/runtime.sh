#!/bin/sh
set -eu

# This script is read inside the container, never interpolated by Compose.

case "${1:-}" in
  persistent)
    : "${REDIS_PASSWORD:?Redis password must not be empty}"
    # Re-enter the official image entrypoint so Redis keeps its normal
    # data-directory ownership setup and non-root runtime user.
    exec docker-entrypoint.sh redis-server --appendonly yes --maxmemory-policy noeviction --requirepass "$REDIS_PASSWORD"
    ;;
  app)
    : "${AUTH_REDIS_PASSWORD:?}" "${INVITATION_REDIS_PASSWORD:?}"
    auth_hash=$(printf '%s' "$AUTH_REDIS_PASSWORD" | sha256sum | cut -d ' ' -f1)
    invitation_hash=$(printf '%s' "$INVITATION_REDIS_PASSWORD" | sha256sum | cut -d ' ' -f1)
    umask 077
    acl=$(mktemp /tmp/wedding-acl.XXXXXX)
    printf '%s\n' 'user default off' \
      "user auth on #$auth_hash ~auth:* +ping +get +set +del +eval +zremrangebyscore +zcard +zadd +pexpire +client|setname +client|setinfo +info +select" \
      "user invitation on #$invitation_hash ~inv:* ~limit:inv:* +ping +get +set +del +eval +time +zremrangebyscore +zcard +zadd +pexpire +client|setname +client|setinfo +info +select" > "$acl"
    chown redis:redis "$acl"
    exec docker-entrypoint.sh redis-server --appendonly yes --maxmemory 512mb --maxmemory-policy noeviction --aclfile "$acl"
    ;;
  app-health)
    unset REDISCLI_AUTH
    if redis-cli -e ping >/dev/null 2>&1; then exit 1; fi
    test "$(REDISCLI_AUTH="$AUTH_REDIS_PASSWORD" redis-cli --user auth --raw -e ping)" = PONG
    test "$(REDISCLI_AUTH="$INVITATION_REDIS_PASSWORD" redis-cli --user invitation --raw -e ping)" = PONG
    ;;
  cache)
    : "${REDIS_PASSWORD:?Redis password must not be empty}"
    exec docker-entrypoint.sh redis-server --maxmemory 128mb --maxmemory-policy noeviction --requirepass "$REDIS_PASSWORD"
    ;;
  health)
    : "${REDIS_PASSWORD:?Redis password must not be empty}"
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
