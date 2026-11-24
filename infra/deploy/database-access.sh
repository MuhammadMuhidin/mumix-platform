#!/usr/bin/env bash
set -euo pipefail
mode=${1:?migration-url or provision}
service=${2:?service}
case "$service" in auth|order|invitation|media) ;; *) exit 2 ;; esac
if [[ "$mode" == migration-url ]]; then
  docker compose config --format json | python3 -c '
import json, sys
from urllib.parse import quote
service = sys.argv[1]
env = json.load(sys.stdin)["services"][service + "-db"]["environment"]
print("postgresql://" + quote(env["POSTGRES_USER"], safe="") + ":" + quote(env["POSTGRES_PASSWORD"], safe="") + "@" + service + "-db:5432/" + quote(env["POSTGRES_DB"], safe=""))
' "$service"
elif [[ "$mode" == provision ]]; then
  runtime_password=$(docker compose config --format json | python3 -c '
import json, sys
from urllib.parse import urlsplit, unquote
url = json.load(sys.stdin)["services"][sys.argv[1] + "-service"]["environment"]["DATABASE_URL"]
print(unquote(urlsplit(url).password or ""))
' "$service")
  docker compose exec -T -e APP_DB_USER="${service}_runtime" -e APP_DB_PASSWORD="$runtime_password" "$service-db" \
    sh -ec 'test "$POSTGRES_USER" != "$APP_DB_USER"; exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v app_user="$APP_DB_USER" -v app_password="$APP_DB_PASSWORD"' <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'app_user') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') \gexec
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L', :'app_user', :'app_password') \gexec
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO :"app_user";
REVOKE ALL ON TABLE public._prisma_migrations FROM :"app_user";
SQL
else
  exit 2
fi
