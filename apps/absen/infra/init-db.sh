#!/bin/sh
set -eu
psql -X --single-transaction -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" --file - <<'SQL'
\getenv migrator MIGRATOR_PASSWORD
\getenv control CONTROL_PASSWORD
\getenv tenant TENANT_PASSWORD
CREATE ROLE absen_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'migrator';
CREATE ROLE absen_control LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'control';
CREATE ROLE absen_tenant LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'tenant';
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO absen_migrator,absen_control,absen_tenant', current_database()) \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO absen_migrator;
ALTER DEFAULT PRIVILEGES FOR ROLE absen_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
