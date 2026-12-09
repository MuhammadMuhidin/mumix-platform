#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
# Do not inherit a product's Compose override/profile or .env.
while IFS= read -r key; do unset "$key"; done < <(compgen -A variable COMPOSE_ || true)
compose=(docker compose --project-name mumix-scanner --env-file /dev/null --file docker-compose.yml)
owned_network() {
  [[ $(docker network inspect --format '{{.Internal}} {{index .Labels "com.docker.compose.project"}}' mumix-scanner) == 'true mumix-scanner' ]]
}
case "${1:-}" in
  build) "${compose[@]}" build scanner; exit ;;
  deploy|start-ci)
    if [[ $1 == start-ci ]]; then
      [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
      export MUMIX_SCANNER_CPUS=1 MUMIX_SCANNER_MEMORY=3g
    fi
    if docker network inspect mumix-scanner >/dev/null 2>&1; then owned_network; fi
    if [[ $1 == deploy ]]; then
      "${compose[@]}" up -d --build --wait --wait-timeout 420 scanner
    else
      "${compose[@]}" up -d --no-build --wait --wait-timeout 420 scanner
    fi
    ;;
  cleanup-ci)
    [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
    if docker network inspect mumix-scanner >/dev/null 2>&1; then owned_network; fi
    exec "${compose[@]}" down --volumes ;;
  status) exec "${compose[@]}" ps --all ;;
  logs) exec "${compose[@]}" logs --tail=100 scanner ;;
  verify) ;;
  *) exit 2 ;;
esac
owned_network
cid=$("${compose[@]}" ps --status running -q scanner)
[[ -n "$cid" ]]
[[ $(docker inspect --format '{{.State.Health.Status}}' "$cid") == healthy ]]
[[ $(docker inspect --format '{{len .HostConfig.PortBindings}}' "$cid") == 0 ]]
[[ $(docker inspect --format '{{.Config.User}}' "$cid") == clamav ]]
[[ $(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' "$cid") == 'mumix-scanner scanner' ]]
printf '%s\n' 'Mumix Scanner siap (jaringan privat, tanpa port host).'
