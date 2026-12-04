#!/usr/bin/env bash
set -euo pipefail
mode=${1:?init, migration-url, verify, verify-exact, snapshot or provision}
service=${2:?service}
case "$service" in auth|order|invitation|media) ;; *) exit 2 ;; esac
# Only return the requested value; never print the resolved Compose configuration.
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
value() {
  docker compose config --format json | python3 "$script_dir/database-config.py" "$service" "$1"
}
owner=$(value USER)
db=$(value NAME)
password=$(value PASSWORD)
runtime="${service}_runtime"

# Check the same database and owner used by provisioning, without logging credentials.
owner_psql() {
  docker compose exec -T -e DB_OWNER="$owner" -e PGPASSWORD="$password" -e DB_NAME="$db" -e APP_DB_USER="$runtime" postgres sh -ec '
    exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$DB_OWNER" -d "$DB_NAME" -v app_user="$APP_DB_USER" "$@"
  ' sh "$@"
}

verify_migrations() {
  local exists applied file name found=0
  exists=$(owner_psql -At -c "SELECT to_regclass('public._prisma_migrations') IS NOT NULL") || return 1
  if [[ $exists != t ]]; then
    echo "Migration verification failed for $service (database $db): public._prisma_migrations is missing. Runtime grants were not changed." >&2
    return 1
  fi
  applied=$(owner_psql -At -c 'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL') || return 1
  for file in "$script_dir/../../services/$service-service/prisma/migrations/"*/migration.sql; do
    [[ -f $file ]] || continue
    found=1
    name=$(basename "$(dirname "$file")")
    if ! grep -Fxq -- "$name" <<< "$applied"; then
      echo "Migration verification failed for $service (database $db): migration $name is not recorded as applied." >&2
      return 1
    fi
  done
  if [[ $found != 1 ]]; then
    echo "Migration verification failed for $service: no migration files in the checkout." >&2
    return 1
  fi
}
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
print("postgresql://"+q("DB_OWNER")+":"+q("DB_PASSWORD")+"@postgres:5432/"+q("DB_NAME")+"?schema=public")
'
elif [[ "$mode" == snapshot ]]; then
  # A missing/empty migration history must never be initialized by make update.
  if [[ $(owner_psql -At -c 'SELECT EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)') != t ]]; then
    echo "Existing migration history missing for $service; use verified recovery, not update." >&2
    exit 1
  fi
  case "$service" in
    auth)
      owner_psql -At -c "SELECT json_build_object('counts', json_build_object('users', (SELECT count(*) FROM public.\"User\"), 'admins', (SELECT count(*) FROM public.\"User\" WHERE role = 'ADMIN' AND \"deletedAt\" IS NULL)))"
      ;;
    order)
      owner_psql -At -c "SELECT json_build_object('counts', json_build_object('orders', (SELECT count(*) FROM public.\"Order\")), 'themes', COALESCE(json_object_agg(\"themeId\", json_build_object('active', active, 'version', version)), '{}'::json)) FROM public.\"ThemeAvailability\""
      ;;
    invitation)
      owner_psql -At -c "SELECT json_build_object('counts', json_build_object('invitations', (SELECT count(*) FROM public.\"Invitation\"), 'wishes', (SELECT count(*) FROM public.\"GuestWish\"), 'rsvps', (SELECT count(*) FROM public.\"GuestRsvp\")), 'themes', COALESCE(json_object_agg(\"themeId\", json_build_object('price', price, 'originalPrice', \"originalPrice\", 'version', version)), '{}'::json)) FROM public.\"ThemePresentation\""
      ;;
    media)
      owner_psql -At -c "SELECT json_build_object('counts', json_build_object('assets', (SELECT count(*) FROM public.\"MediaAsset\"), 'orders', (SELECT count(*) FROM public.\"MediaOrder\")))"
      ;;
  esac
elif [[ "$mode" == verify ]]; then
  verify_migrations
elif [[ "$mode" == verify-exact ]]; then
  verify_migrations
  if [[ $(owner_psql -At -c 'SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL') != 0 ]]; then
    echo "Histori migrasi $service memiliki migrasi yang belum selesai." >&2
    exit 1
  fi
  expected=$(
    for file in "$script_dir/../../services/$service-service/prisma/migrations/"*/migration.sql; do
      [[ -f $file ]] || continue
      hash=$(sha256sum < "$file") || exit 1
      printf '%s\t%s\n' "$(basename "$(dirname "$file")")" "${hash%% *}"
    done | LC_ALL=C sort
  )
  applied=$(owner_psql -At -F $'\t' -c 'SELECT migration_name, checksum FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C"')
  if [[ $applied != "$expected" ]]; then
    echo "Histori atau checksum migrasi $service berbeda. Operasi dihentikan." >&2
    exit 1
  fi
elif [[ "$mode" == provision ]]; then
  verify_migrations
  echo "Provisioning runtime access for $service (database $db)."
  owner_psql --single-transaction -f - <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO :"app_user";
REVOKE ALL ON TABLE public._prisma_migrations FROM :"app_user";
SQL
  if [[ "$service" == auth ]]; then
    owner_psql --single-transaction -f - <<'SQL'
REVOKE INSERT, UPDATE, DELETE ON TABLE public."AdminSsoBinding" FROM :"app_user";
GRANT SELECT ON TABLE public."AdminSsoBinding" TO :"app_user";
SQL
  fi
else
  exit 2
fi
