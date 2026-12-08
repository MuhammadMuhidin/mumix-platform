#!/bin/sh
set -eu
# Probe the actual password-authenticated TCP path, not just pg_isready.
# Do not print passwords or connection URLs.
check_role() {
  role=$1
  password=$2
  if ! result=$(PGPASSWORD="$password" PGCONNECT_TIMEOUT=5 psql -XAt -w -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$role" -d "$POSTGRES_DB" -c "SELECT current_user = '$role' AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication) FROM pg_roles WHERE rolname = current_user" 2>/dev/null); then
    printf '%s\n' "Cash PostgreSQL authentication failed: $role" >&2
    exit 1
  fi
  if [ "$result" != t ]; then
    printf '%s\n' "Cash PostgreSQL role privileges invalid: $role" >&2
    exit 1
  fi
  # A TCP connection with a deliberately incorrect password must fail.
  if PGPASSWORD="${password}-invalid" PGCONNECT_TIMEOUT=5 psql -XAt -w -h 127.0.0.1 -U "$role" -d "$POSTGRES_DB" -c 'SELECT 1' >/dev/null 2>&1; then
    printf '%s\n' "Cash PostgreSQL accepted incorrect credentials: $role" >&2
    exit 1
  fi
  printf '%s\n' "Cash PostgreSQL role verified: $role"
}
check_role cash_migrator "$MIGRATOR_PASSWORD"
check_role cash_control "$CONTROL_PASSWORD"
check_role cash_tenant "$TENANT_PASSWORD"
check_role cash_public "$PUBLIC_PASSWORD"
