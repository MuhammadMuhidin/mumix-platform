#!/bin/sh
set -eu
psql -X --single-transaction -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" --file - <<'SQL'
\getenv migrator MIGRATOR_PASSWORD
\getenv runtime RUNTIME_PASSWORD
CREATE ROLE booking_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'migrator';
CREATE ROLE booking_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'runtime';
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO booking_migrator,booking_runtime', current_database()) \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO booking_migrator;
GRANT USAGE ON SCHEMA public TO booking_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE booking_migrator IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO booking_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE booking_migrator IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO booking_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE booking_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
