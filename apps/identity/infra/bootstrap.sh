#!/usr/bin/env bash
# Offline temporary bootstrap; requires an isolated host and stopped Keycloak.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -t 0 && -t 2 && ${IDENTITY_STAGING_APPROVAL:-} == isolated ]] || { echo 'Isolated staging and interactive terminal required' >&2; exit 1; }
python3 infra/ops.py config
python3 infra/check-realm.py
if env | grep -q '^COMPOSE_'; then echo 'Compose overrides rejected' >&2; exit 1; fi
# Require a digest-pinned image even during bootstrap.
python3 infra/ops.py build
dc=(docker compose --project-name identity --env-file .env -f docker-compose.yml)
[[ -z "$("${dc[@]}" ps --status running -q server)" ]] || { echo 'Stop Identity server before offline bootstrap' >&2; exit 1; }
read -rs -p 'Temporary bootstrap password (minimum 20 characters): ' BOOTSTRAP_PASSWORD
printf '\n' >&2
[[ ${#BOOTSTRAP_PASSWORD} -ge 20 ]] || exit 1
export BOOTSTRAP_PASSWORD
trap 'unset BOOTSTRAP_PASSWORD' EXIT
"${dc[@]}" up -d --wait postgres
"${dc[@]}" run --rm --no-deps -T -e BOOTSTRAP_PASSWORD server bootstrap-admin user --username temporary-bootstrap --password:env BOOTSTRAP_PASSWORD
echo 'Temporary bootstrap created. Configure a protected operator and remove this temporary account before any ingress.'
