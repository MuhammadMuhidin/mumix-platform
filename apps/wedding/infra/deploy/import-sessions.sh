#!/usr/bin/env bash
# Called with all legacy writers stopped. Never open the original AOF for writing.
set -euo pipefail
project=${COMPOSE_PROJECT_NAME:-wedding}
volume="${project}_redis_app_data"
volumes=$(docker volume ls --format '{{.Name}}')
grep -Fxq "$volume" <<< "$volumes" || exit 0
labels=$(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}} {{index .Labels "com.docker.compose.volume"}}' "$volume")
[[ $labels == "$project redis_app_data" ]] || { echo 'Unexpected legacy Redis volume identity.' >&2; exit 1; }
active=$(docker ps -q --filter "volume=$volume")
[[ -z $active ]] || { echo 'Stop the legacy Redis writers before importing sessions.' >&2; exit 1; }
sql=(docker compose exec -T postgres sh -ec 'exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$AUTH_DB_NAME"')
if [[ $("${sql[@]}" <<< "SELECT to_regclass('wedding_cutover.redis_sessions') IS NOT NULL") == t ]]; then exit 0; fi

image=$(docker compose config --images redis-queue)
umask 077
rows=$(mktemp)
trap 'rm -f -- "$rows"' EXIT
# No network, host ports, source-volume writes, or Redis credentials are required.
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=volume,src=$volume,dst=/legacy,readonly" --tmpfs /data:uid=999,gid=1000,mode=0700 \
  -i --entrypoint sh "$image" -es > "$rows" <<'REDIS'
test -s /legacy/appendonlydir/appendonly.aof.manifest
cp -R /legacy/. /data/
cd /data
redis-server --daemonize yes --pidfile /data/redis.pid --logfile /data/import.log --port 0 \
  --unixsocket /data/import.sock --unixsocketperm 600 --appendonly yes --aof-load-truncated no
i=0
until redis-cli -s /data/import.sock ping 2>/dev/null | grep -qx PONG; do
  i=$((i+1)); test "$i" -lt 120; sleep 1
done
redis-cli -s /data/import.sock --scan --pattern 'auth:session:*' > /data/keys
while IFS= read -r key; do
  redis-cli -e --raw -s /data/import.sock EVAL '
    local value=redis.call("GET",KEYS[1])
    if not value then return "" end
    local session=cjson.decode(value)
    local expires=redis.call("PEXPIRETIME",KEYS[1])
    if expires < 0 then return redis.error_reply("Invalid session expiry") end
    return table.concat({string.sub(KEYS[1],14),session.userId,session.version,expires},"\t")
  ' 1 "$key"
done < /data/keys
REDIS
# Validate before exposing any row to the psql input language.
if LC_ALL=C grep -Evq '^$|^[0-9a-f]{64}[[:blank:]][0-9a-fA-F-]{36}[[:blank:]][1-9][0-9]*[[:blank:]][0-9]+$' "$rows"; then
  echo 'Invalid legacy session record.' >&2; exit 1
fi
{
  cat <<'SQL'
BEGIN;
CREATE SCHEMA wedding_cutover;
REVOKE ALL ON SCHEMA wedding_cutover FROM PUBLIC, auth_runtime;
CREATE TABLE wedding_cutover.redis_sessions (completed_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON wedding_cutover.redis_sessions FROM PUBLIC, auth_runtime;
CREATE TEMP TABLE imported(token_hash text,user_id uuid,version integer,expires_ms bigint) ON COMMIT DROP;
COPY imported FROM STDIN;
SQL
  sed '/^$/d' "$rows"
  cat <<'SQL'
\.
INSERT INTO wedding_auth_sessions(namespace,token_hash,user_id,version,expires_at)
SELECT DISTINCT 'auth',i.token_hash,i.user_id,i.version,to_timestamp(i.expires_ms / 1000.0)
FROM imported i JOIN "User" u ON u.id=i.user_id AND u.version=i.version
WHERE to_timestamp(i.expires_ms / 1000.0)>clock_timestamp();
INSERT INTO wedding_cutover.redis_sessions DEFAULT VALUES;
COMMIT;
SQL
} | "${sql[@]}"
