#!/bin/sh
set -eu
# Official PostgreSQL entrypoint executes this only on an empty PGDATA.
# Keep all grants and role creation atomic. No password or SQL echo.
psql -X --single-transaction -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" --file - <<'SQL'
\getenv migrator MIGRATOR_PASSWORD
\getenv control CONTROL_PASSWORD
\getenv tenant TENANT_PASSWORD
\getenv reader PUBLIC_PASSWORD
CREATE ROLE cash_migrator LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE PASSWORD :'migrator';
CREATE ROLE cash_control LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE PASSWORD :'control';
CREATE ROLE cash_tenant LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE PASSWORD :'tenant';
CREATE ROLE cash_public LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE PASSWORD :'reader';
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO cash_migrator,cash_control,cash_tenant,cash_public', current_database()) \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO cash_migrator;
GRANT USAGE ON SCHEMA public TO cash_control,cash_tenant,cash_public;
ALTER DEFAULT PRIVILEGES FOR ROLE cash_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
