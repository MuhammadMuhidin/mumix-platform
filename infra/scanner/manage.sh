#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
compose=(docker compose --project-name mumix-scanner --env-file /dev/null --file docker-compose.yml)
case "${1:-}" in
  deploy)
    # Never adopt an unrelated network with the same name.
    if docker network inspect mumix-scanner >/dev/null 2>&1; then
      [[ $(docker network inspect --format '{{.Internal}} {{index .Labels "com.docker.compose.project"}}' mumix-scanner) == 'true mumix-scanner' ]]
    fi
    "${compose[@]}" up -d --build --wait --wait-timeout 420 scanner
    ;;
  status) exec "${compose[@]}" ps --all ;;
  logs) exec "${compose[@]}" logs --tail=100 scanner ;;
  verify) ;;
  *) echo 'Gunakan scanner-deploy, scanner-status, scanner-verify atau scanner-logs.' >&2; exit 2 ;;
esac
[[ $(docker network inspect --format '{{.Internal}} {{index .Labels "com.docker.compose.project"}}' mumix-scanner) == 'true mumix-scanner' ]]
cid=$("${compose[@]}" ps --status running -q scanner)
[[ -n "$cid" ]]
[[ $(docker inspect --format '{{.State.Health.Status}}' "$cid") == healthy ]]
[[ $(docker inspect --format '{{len .HostConfig.PortBindings}}' "$cid") == 0 ]]
printf '%s\n' 'Mumix Scanner siap (jaringan privat, tanpa port host).'
