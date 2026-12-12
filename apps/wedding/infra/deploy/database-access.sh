#!/usr/bin/env bash
set -euo pipefail
mode=${1:?init, migration-url, verify, verify-exact, verify-boundary, history, snapshot or provision}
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

# Only the existing domain tables are granted to runtime. A new migration that
# creates a table must explicitly extend this contract before deployment.
case "$service" in
 auth) allowed='User,customer_password_tokens,customer_password_outbox,customer_password_rate_limits,customer_email_change_notices,notification_outbox,notification_send_budget,notification_recipients,wedding_auth_sessions,wedding_auth_login_windows';;
 order) allowed='Order,ThemeAvailability,notification_relay_outbox';;
 invitation) allowed='Invitation,GuestWish,GuestRsvp,OrderStatusEvent,ThemePresentation,MusicTrack,notification_relay_outbox,wedding_guest_windows';;
 media) allowed='MediaOrder,MediaAsset';;
esac
verify_boundary() {
  local result
  result=$(owner_psql -qAt -v allowed="$allowed" -f - <<'SQL'
SELECT EXISTS (
 SELECT 1 FROM pg_roles r
 WHERE r.rolname=:'app_user' AND r.rolcanlogin
   AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolinherit)
   AND NOT EXISTS(SELECT 1 FROM pg_roles g WHERE g.oid<>r.oid AND pg_has_role(r.oid,g.oid,'MEMBER'))
   AND NOT has_schema_privilege(r.oid,'public','CREATE')
   AND NOT has_database_privilege(r.oid,current_database(),'CREATE,TEMP')
   AND NOT EXISTS(
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f','S')
        AND (c.relowner=r.oid OR (c.relkind<>'S' AND NOT c.relname=ANY(string_to_array(:'allowed',','))
          AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
               OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))))
   )
   AND NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p')
        AND c.relname=ANY(string_to_array(:'allowed',','))
        AND has_table_privilege(r.oid,c.oid,'TRUNCATE,REFERENCES,TRIGGER')
   )
);
SQL
) || return 1
  if [[ $result != t ]]; then
    echo "Runtime role/grant boundary failed: $service. Inspect database-security; do not bypass." >&2
    return 1
  fi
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
migration_history() {
  if [[ $(owner_psql -At -c 'SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL') != 0 ]]; then
    echo "Histori migrasi $service tidak dapat diverifikasi." >&2
    return 1
  fi
  owner_psql -At -F $'\t' -c 'SELECT migration_name, checksum FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C"'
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
print("postgresql://"+q("DB_OWNER")+":"+q("DB_PASSWORD")+"@wedding-postgres:5432/"+q("DB_NAME")+"?schema=public")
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
elif [[ "$mode" == history ]]; then
  migration_history
elif [[ "$mode" == verify-exact ]]; then
  verify_migrations
  expected=$(
    for file in "$script_dir/../../services/$service-service/prisma/migrations/"*/migration.sql; do
      [[ -f $file ]] || continue
      hash=$(sha256sum < "$file") || exit 1
      printf '%s\t%s\n' "$(basename "$(dirname "$file")")" "${hash%% *}"
    done | LC_ALL=C sort
  )
  applied=$(migration_history)
  if [[ $applied != "$expected" ]]; then
    echo "Histori atau checksum migrasi $service berbeda. Operasi dihentikan." >&2
    exit 1
  fi
elif [[ "$mode" == verify-boundary ]]; then
  verify_boundary
elif [[ "$mode" == provision ]]; then
  verify_migrations
  echo "Provisioning runtime access for $service (database $db)."
  {
    cat <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('REVOKE TEMP, CREATE ON DATABASE %I FROM PUBLIC, %I',current_database(), :'app_user') \gexec
REVOKE ALL ON SCHEMA public FROM :"app_user";
GRANT USAGE ON SCHEMA public TO :"app_user";
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM :"app_user";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM :"app_user";
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM :"app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";
SQL
    case "$service" in
      auth) cat <<'SQL'
GRANT SELECT, INSERT, UPDATE, DELETE ON "User", customer_password_tokens, customer_password_outbox, customer_password_rate_limits, customer_email_change_notices, notification_outbox, notification_send_budget, wedding_auth_sessions, wedding_auth_login_windows TO :"app_user";
GRANT EXECUTE ON FUNCTION wedding_auth_allow_login(text,text,text) TO :"app_user";
GRANT SELECT ON notification_recipients TO :"app_user";
SQL
        ;;
      order) cat <<'SQL'
GRANT SELECT, INSERT, UPDATE, DELETE ON "Order", "ThemeAvailability", notification_relay_outbox TO :"app_user";
SQL
        ;;
      invitation) cat <<'SQL'
GRANT SELECT, INSERT, UPDATE, DELETE ON "Invitation", "GuestWish", "GuestRsvp", "OrderStatusEvent", "ThemePresentation", "MusicTrack", notification_relay_outbox, wedding_guest_windows TO :"app_user";
GRANT EXECUTE ON FUNCTION wedding_guest_allow(text) TO :"app_user";
SQL
        ;;
      media) cat <<'SQL'
GRANT SELECT, INSERT, UPDATE, DELETE ON "MediaOrder", "MediaAsset" TO :"app_user";
SQL
        ;;
    esac
    cat <<'SQL'
REVOKE ALL ON TABLE public._prisma_migrations FROM :"app_user";
SQL
  } | owner_psql --single-transaction -f -
  verify_boundary
else
  exit 2
fi
