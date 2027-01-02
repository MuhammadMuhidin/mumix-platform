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
    if [[ -n ${MUMIX_CI_SCANNER_VOLUME:-} ]]; then
      [[ ${MUMIX_CI_VOLUME_ID:-} =~ ^[a-f0-9]{24}$ &&
         $MUMIX_CI_SCANNER_VOLUME == "mumix-ci-$MUMIX_CI_VOLUME_ID-scanner" ]] || exit 2
    fi
    ;;
esac
# Serialize scanner mutations in this checkout without creating a host lock file.
case "$action" in
  config|resources|deploy|start-dev|cleanup-ci-dev)
    exec 9<.
    flock -n 9 || { echo 'Operasi scanner lain sedang berjalan.' >&2; exit 1; }
    ;;
esac
env_file=/dev/null
case "$action" in
  config|resources|deploy)
    # The private production file wins; never silently override it from the shell.
    if [[ $action != deploy || -e .env || -L .env ]]; then
      if [[ -v SHARED_SCANNER_CPUS || -v SHARED_SCANNER_MEMORY ]]; then
        echo 'Gunakan infra/scanner/.env, bukan override environment.' >&2
        exit 1
      fi
      if [[ $action == config ]]; then
        python3 config.py init
      else
        python3 config.py validate
      fi
      env_file=.env
    fi
    ;;
esac
compose=(docker compose --project-name "$project" --env-file "$env_file" "${files[@]}")
owned_network() {
  local network=$1 internal=$2 key=$3
  [[ $(docker network inspect --format '{{.Internal}} {{index .Labels "com.docker.compose.project"}} {{index .Labels "com.docker.compose.network"}}' "$network") == "$internal $project $key" ]]
}
guard_resources() {
  local network key internal volume="${project}_scanner_signatures"
  if [[ $project == shared-dev ]]; then
    volume=${MUMIX_CI_SCANNER_VOLUME:-$volume}
  fi
  for key in scanner scanner_updates; do
    network="${project}_$key"
    internal=false; [[ $key != scanner ]] || internal=true
    if docker network inspect "$network" >/dev/null 2>&1; then owned_network "$network" "$internal" "$key"; fi
  done
  if docker volume inspect "$volume" >/dev/null 2>&1; then
    [[ $(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}} {{index .Labels "com.docker.compose.volume"}}' "$volume") == "$project scanner_signatures" ]]
  fi
  if docker container inspect "$project-scanner" >/dev/null 2>&1; then
    [[ $(docker container inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' "$project-scanner") == "$project scanner" ]]
  fi
}
verify_scanner() {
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
}
case "$action" in
  config)
    "${compose[@]}" config --format json | python3 ../deploy/no-published-ports.py
    printf '%s\n' 'Konfigurasi scanner valid.'
    exit ;;
  resources)
    guard_resources
    verify_scanner
    "${compose[@]}" config --format json | python3 ../deploy/resources.py shared
    verify_scanner
    exit ;;
  build) "${compose[@]}" build scanner; exit ;;
  deploy|start-dev)
    guard_resources
    if [[ $action == deploy ]]; then
      if docker container inspect mumix-scanner >/dev/null 2>&1 || docker volume inspect mumix-scanner_signatures >/dev/null 2>&1; then
        echo 'Legacy scanner exists; use a verified backup and a scoped clean installation.' >&2
        exit 1
      fi
      "${compose[@]}" config --format json | python3 ../deploy/no-published-ports.py
      "${compose[@]}" up -d --build --wait --wait-timeout 420 scanner
    else
      export SHARED_SCANNER_CPUS=1 SHARED_SCANNER_MEMORY=3g
      "${compose[@]}" up -d --no-build --wait --wait-timeout 420 scanner
    fi
    ;;
  cleanup-ci-dev)
    guard_resources
    exec "${compose[@]}" down ;;
  status|status-dev) exec "${compose[@]}" ps --all ;;
  logs|logs-dev) exec "${compose[@]}" logs --tail=100 scanner ;;
  verify) guard_resources ;;
  *) exit 2 ;;
esac
verify_scanner
