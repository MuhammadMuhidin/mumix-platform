#!/bin/sh
# Baked into /docker-entrypoint-initdb.d and run again by the postgres-init
# provision step (docker-compose.yml). Every statement stays idempotent: a
# retry after successful provisioning must not rotate or duplicate roles.
set -eu
if [ -z "${MIGRATOR_PASSWORD:-}" ] || [ -z "${CONTROL_PASSWORD:-}" ] || [ -z "${TENANT_PASSWORD:-}" ]; then
  # Disposable fixtures (tests/integration/run.sh) run without the release
  # passwords and provision their own minimal roles for the SQL contracts.
  exit 0
fi
psql -X --single-transaction -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" --file - <<'SQL'
\getenv migrator MIGRATOR_PASSWORD
\getenv control CONTROL_PASSWORD
\getenv tenant TENANT_PASSWORD
SELECT pg_advisory_xact_lock(78162041);
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L',name,secret)
 FROM (VALUES ('order_migrator', :'migrator'), ('order_control', :'control'),
              ('order_tenant', :'tenant')) AS credentials(name,secret)
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=name) \gexec
DO $$
BEGIN
 IF EXISTS(SELECT FROM pg_roles r WHERE r.rolname IN ('order_migrator','order_control','order_tenant')
   AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR
        EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))) THEN
   RAISE EXCEPTION 'Unsafe Order role privileges';
 END IF;
END $$;
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO order_migrator,order_control,order_tenant', current_database()) \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO order_migrator;
SQL
