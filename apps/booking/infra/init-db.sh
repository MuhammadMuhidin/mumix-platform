#!/bin/sh
# Also streamed to the existing PostgreSQL container after backup on upgrade.
set -eu
psql -X --single-transaction -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" --file - <<'SQL'
\getenv migrator MIGRATOR_PASSWORD
\getenv control CONTROL_PASSWORD
\getenv tenant TENANT_PASSWORD
\getenv guest PUBLIC_PASSWORD
SELECT pg_advisory_xact_lock(78162041);
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L',name,secret)
 FROM (VALUES ('booking_migrator', :'migrator'), ('booking_control', :'control'),
              ('booking_tenant', :'tenant'), ('booking_public', :'guest')) AS credentials(name,secret)
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=name) \gexec
-- Historical migrations 0016/17 reference the old role by name.
SELECT 'CREATE ROLE booking_runtime NOLOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='booking_runtime') \gexec
DO $$
BEGIN
 IF EXISTS(SELECT FROM pg_roles r WHERE r.rolname IN ('booking_migrator','booking_control','booking_tenant','booking_public','booking_runtime')
   AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR
        EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))) THEN
   RAISE EXCEPTION 'Unsafe Booking role privileges';
 END IF;
END $$;
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO booking_migrator,booking_control,booking_tenant,booking_public', current_database()) \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO booking_migrator;
CREATE SCHEMA IF NOT EXISTS booking_api AUTHORIZATION booking_migrator;
ALTER DEFAULT PRIVILEGES FOR ROLE booking_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
