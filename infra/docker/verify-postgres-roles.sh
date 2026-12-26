#!/bin/sh
# Read-only probe, run inside a disposable database container. No credential output.
# SKIP_NEGATIVE_TEST=1: routine deploy/update; full negative probe via explicit verify/manual.
set -eu
host=$1
db=$2
shift 2
if [ "$#" -eq 0 ] || [ $(( $# % 2 )) -ne 0 ]; then
  echo "Expected one or more role and credential-variable pairs" >&2
  exit 2
fi
while [ "$#" -gt 0 ]; do
  role=$1
  key=$2
  shift 2
  password=$(printenv "$key")
  [ -n "$password" ]
  if ! result=$(PGPASSWORD="$password" PGCONNECT_TIMEOUT=5 psql -XAt -w -v ON_ERROR_STOP=1 -h "$host" -U "$role" -d "$db" -c 'SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication) FROM pg_roles WHERE rolname = current_user' 2>/dev/null); then
    echo "PostgreSQL authentication failed: $role" >&2
    exit 1
  fi
  [ "$result" = t ] || { echo "Unexpected privileges: $role" >&2; exit 1; }
  if [ "${SKIP_NEGATIVE_TEST:-0}" != "1" ] && PGPASSWORD="${password}-invalid" PGCONNECT_TIMEOUT=5 psql -XAt -w -h "$host" -U "$role" -d "$db" -c 'SELECT 1' >/dev/null 2>&1; then
    echo "Incorrect password accepted: $role" >&2
    exit 1
  fi
  echo "PostgreSQL role verified: $role"
done
