#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
while IFS= read -r key; do unset "$key"; done < <(compgen -A variable COMPOSE_ || true)
action=${1:-}
project=shared
files=(--file docker-compose.yml)
case "$action" in
  start-dev|cleanup-ci-dev|status-dev|logs-dev)
    project=shared-dev
    files+=(--file docker-compose.dev.yml)
    ;;
esac
compose=(docker compose --project-name "$project" --env-file /dev/null "${files[@]}")
owned_network() {
  local network=$1 internal=$2 key=$3
  [[ $(docker network inspect --format '{{.Internal}} {{index .Labels "com.docker.compose.project"}} {{index .Labels "com.docker.compose.network"}}' "$network") == "$internal $project $key" ]]
}
guard_resources() {
  local network key internal
  for key in scanner scanner_updates; do
    network="${project}_$key"
    internal=false; [[ $key != scanner ]] || internal=true
    if docker network inspect "$network" >/dev/null 2>&1; then owned_network "$network" "$internal" "$key"; fi
  done
  if docker volume inspect "${project}_scanner_signatures" >/dev/null 2>&1; then
    [[ $(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}} {{index .Labels "com.docker.compose.volume"}}' "${project}_scanner_signatures") == "$project scanner_signatures" ]]
  fi
  if docker container inspect "$project-scanner" >/dev/null 2>&1; then
    [[ $(docker container inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' "$project-scanner") == "$project scanner" ]]
  fi
}
hosted_ci() { [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; }
case "$action" in
  build) "${compose[@]}" build scanner; exit ;;
  deploy|start-ci|start-dev)
    guard_resources
    if [[ $action == deploy ]]; then
      if docker container inspect mumix-scanner >/dev/null 2>&1 || docker volume inspect mumix-scanner_signatures >/dev/null 2>&1; then
        echo 'Legacy scanner exists; use a verified backup and a scoped clean installation.' >&2
        exit 1
      fi
      "${compose[@]}" up -d --build --wait --wait-timeout 420 scanner
    else
      if [[ $action == start-ci ]]; then hosted_ci; fi
      export SHARED_SCANNER_CPUS=1 SHARED_SCANNER_MEMORY=3g
      "${compose[@]}" up -d --no-build --wait --wait-timeout 420 scanner
    fi
    ;;
  cleanup-ci|cleanup-ci-dev)
    hosted_ci
    guard_resources
    exec "${compose[@]}" down --volumes ;;
  status|status-dev) exec "${compose[@]}" ps --all ;;
  logs|logs-dev) exec "${compose[@]}" logs --tail=100 scanner ;;
  verify) guard_resources ;;
  *) exit 2 ;;
esac
owned_network "${project}_scanner" true scanner
owned_network "${project}_scanner_updates" false scanner_updates
cid=$("${compose[@]}" ps --status running -q scanner)
[[ -n "$cid" ]]
[[ $(docker inspect --format '{{.State.Health.Status}}' "$cid") == healthy ]]
if [[ $project == shared ]]; then
  [[ $(docker inspect --format '{{len .HostConfig.PortBindings}}' "$cid") == 0 ]]
fi
[[ $(docker inspect --format '{{.Config.User}}' "$cid") == clamav ]]
[[ $(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' "$cid") == "$project scanner" ]]
printf '%s\n' 'Shared scanner siap.'
