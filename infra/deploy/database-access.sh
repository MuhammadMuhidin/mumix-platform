#!/usr/bin/env bash
set -euo pipefail
mode=${1:?init, migration-url or provision}
service=${2:?service}
case "$service" in auth|order|invitation|media) ;; *) exit 2 ;; esac
# Only return the requested value; never print the resolved Compose configuration.
value() {
  docker compose config --format json | python3 -c '
import json,sys
from urllib.parse import urlsplit,unquote
s=json.load(sys.stdin)["services"]
domain, field=sys.argv[1:]
if field=="runtime":
    service={"auth":"core","order":"backend","invitation":"backend","media":"media"}[domain]
    key={"order":"ORDER_DATABASE_URL","invitation":"INVITATION_DATABASE_URL"}.get(domain,"DATABASE_URL")
    print(unquote(urlsplit(s[service]["environment"][key]).password or ""))
else:
    print(s["postgres"]["environment"][domain.upper()+"_DB_"+field])
' "$service" "$1"
}
owner=$(value USER)
db=$(value NAME)
password=$(value PASSWORD)
runtime="${service}_runtime"
if [[ "$mode" == init ]]; then
  docker compose config --format json | python3 -c '
import json,re,sys
e=json.load(sys.stdin)["services"]["postgres"]["environment"]
domains=("AUTH","ORDER","INVITATION","MEDIA")
users=[e[d+"_DB_USER"] for d in domains]
dbs=[e[d+"_DB_NAME"] for d in domains]
reserved={"wedding_admin","postgres","template0","template1",*(d.lower()+"_runtime" for d in domains)}
for group in (users,dbs):
    if len(set(group))!=4 or any(not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}",x) or x.lower().startswith("pg_") or x in reserved for x in group):
        sys.exit("Database names and owner roles must be distinct safe identifiers.")
'
  runtime_password=$(value runtime)
  docker compose exec -T -e DB_OWNER="$owner" -e DB_PASSWORD="$password" -e DB_NAME="$db" -e APP_DB_USER="$runtime" -e APP_DB_PASSWORD="$runtime_password" postgres sh -ec '
    exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -v owner="$DB_OWNER" -v password="$DB_PASSWORD" -v db="$DB_NAME" -v app_user="$APP_DB_USER" -v app_password="$APP_DB_PASSWORD"
  ' <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'owner') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=:'owner') \gexec
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L', :'owner', :'password') \gexec
SELECT format('CREATE ROLE %I LOGIN', :'app_user') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=:'app_user') \gexec
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L', :'app_user', :'app_password') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'owner') WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname=:'db') \gexec
REVOKE CONNECT ON DATABASE :"db" FROM PUBLIC;
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO :"owner", :"app_user";
SQL
elif [[ "$mode" == migration-url ]]; then
  DB_OWNER="$owner" DB_PASSWORD="$password" DB_NAME="$db" python3 -c '
import os
from urllib.parse import quote
q=lambda k:quote(os.environ[k],safe="")
print("postgresql://"+q("DB_OWNER")+":"+q("DB_PASSWORD")+"@postgres:5432/"+q("DB_NAME"))
'
elif [[ "$mode" == provision ]]; then
  docker compose exec -T -e DB_OWNER="$owner" -e PGPASSWORD="$password" -e DB_NAME="$db" -e APP_DB_USER="$runtime" postgres sh -ec '
    exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$DB_OWNER" -d "$DB_NAME" -v app_user="$APP_DB_USER"
  ' <<'SQL'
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
