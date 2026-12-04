#!/usr/bin/env bash
# Encrypted backup only; no restore to the running database.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
[[ $# == 2 ]] || { echo 'Usage: bash infra/backup.sh GPG_RECIPIENT /private/path/backup.gpg' >&2; exit 2; }
recipient=$1
target=$2
[[ $target == /* && $target == *.gpg && ! -e $target && ! -L $target && -d $(dirname "$target") ]] || { echo 'Use a new absolute encrypted backup path' >&2; exit 2; }
[[ ! -L .env && -f .env && $(stat -c %a .env) == 600 ]] || exit 2
[[ -d .state && ! -L .state && $(stat -c %a .state) == 700 ]] || exit 2
[[ ! -L .state/operator.lock ]] || exit 2
exec 9>>.state/operator.lock
flock -n 9
if env | grep -Eq '^(COMPOSE_|IDENTITY_DB_PASSWORD=|POSTGRES_IMAGE=|IDENTITY_IMAGE=|IDENTITY_HOSTNAME=|IDENTITY_PORT=|IDENTITY_PROXY_TRUSTED_ADDRESSES=|IDENTITY_CPUS=|IDENTITY_MEMORY=|POSTGRES_CPUS=|POSTGRES_MEMORY=)'; then echo 'Remove overrides' >&2; exit 2; fi
tmp=$(mktemp "$(dirname "$target")/.identity-backup.XXXXXX")
trap 'rm -f "$tmp"' EXIT
docker compose --project-name identity --env-file .env -f docker-compose.yml exec -T postgres pg_dump --format=custom --no-owner --no-acl --username=identity identity | gpg --batch --encrypt --recipient "$recipient" --output - > "$tmp"
[[ -s $tmp ]] || exit 1
ln "$tmp" "$target"
echo 'Encrypted backup created; restore drill and off-host copy are still required.'
