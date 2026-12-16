#!/usr/bin/env bash
# Each native Linux user owns exactly one local rootless Docker daemon.
set -euo pipefail
die(){ echo "::error::$*" >&2; exit 1; }
slot=${1:-}
case "$slot" in landing|order|booking|cash) ;; *) die 'Unknown runner slot.' ;; esac
uid=$(id -u)
[[ $uid -ge 1000 && $(id -un) == "mumix-ci-$slot" ]] || die "Use Linux user mumix-ci-$slot."
grep -qi microsoft /proc/sys/kernel/osrelease || die 'WSL2 kernel required.'
[[ $(uname -m) == x86_64 && $(stat -fc %T /sys/fs/cgroup) == cgroup2fs ]] || die 'x64 and cgroup v2 required.'
[[ "$HOME" == "/home/mumix-ci-$slot" && ! -L $HOME && $(stat -c '%u %a' "$HOME") == "$uid 700" ]] || die 'Dedicated private slot home required.'
for group in $(id -Gn); do
  case "$group" in docker|sudo|wheel|adm) die "Unexpected privileged group: $group" ;; esac
done
[[ -z ${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${DOCKER_CONFIG:-} ]] || die 'Docker endpoint overrides rejected.'
socket="/run/user/$uid/docker.sock"
[[ -S $socket && ! -L $socket && $(stat -c %u "$socket") == "$uid" ]] || die 'Own rootless Docker socket required.'
[[ $(docker context inspect --format '{{.Endpoints.docker.Host}}') == "unix://$socket" ]] || die 'Wrong Docker context; select rootless.'
[[ $(docker info --format '{{json .SecurityOptions}}') == *'"name=rootless"'* ]] || die 'Rootless Docker required.'
[[ $(docker info --format '{{.CgroupDriver}} {{.CgroupVersion}}') == 'systemd 2' ]] || die 'Rootless resource limits require cgroup v2 and systemd.'
root=$(docker info --format '{{.DockerRootDir}}')
[[ $(realpath "$root") == "$(realpath "$HOME/.local/share/docker")" ]] || die 'Use private default Docker data root.'
controllers="/sys/fs/cgroup/user.slice/user-$uid.slice/user@$uid.service/cgroup.controllers"
[[ -r $controllers ]] || die 'Missing delegated cgroup controllers.'
for controller in cpu memory pids; do
  grep -qw "$controller" "$controllers" || die "Missing delegated cgroup controller: $controller"
done
docker compose version >/dev/null
case "${2:-}" in
  '') ;;
  empty)
    containers=$(docker ps -aq) || die "Cannot enumerate containers."
    volumes=$(docker volume ls -q) || die "Cannot enumerate volumes."
    [[ -z "$containers" && -z "$volumes" ]] || die 'Residual containers or volumes; inspect this slot before rerunning.'
    networks=$(docker network ls --format '{{.Name}}')
    while IFS= read -r network; do
      case "$network" in bridge|host|none|'') ;; *) die "Residual network: $network";; esac
    done <<< "$networks"
    case "$slot" in
      landing) ports=() ;;
      order) ports=(3140 53311) ;;
      booking) ports=(3151 53312) ;;
      cash) ports=(3000 55432 59000 53310) ;;
    esac
    for port in "${ports[@]}"; do
      listeners=$(ss -H -ltn "sport = :$port")
      [[ -z $listeners ]] || die "Reserved host port $port is occupied."
    done
    ;;
  *) die 'Unknown slot check mode.' ;;
esac
printf 'WSL slot %s: uid=%s daemon=%s\n' "$slot" "$uid" "$(docker info --format '{{.ID}}')"
