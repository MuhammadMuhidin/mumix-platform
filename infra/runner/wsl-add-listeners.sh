#!/usr/bin/env bash
# Optional operator-only setup: keep the existing LENOVO listener and add four.
set -euo pipefail
umask 077
die(){ echo "Runner setup: $*" >&2; exit 1; }
[[ $(id -u) != 0 ]] || die 'Use the existing non-root WSL runner account.'
grep -qi microsoft /proc/sys/kernel/osrelease || die 'Run in WSL.'
[[ $(uname -m) == x86_64 ]] || die 'x64 required.'
home="$HOME/mumix-v1-runners"
service="$HOME/.config/systemd/user/mumix-v1-listener@.service"
mode=${1:-status}
case "$mode" in setup|status|start|stop|restart|enable|disable) ;; *) die 'Usage: wsl-add-listeners.sh setup|status|start|stop|restart|enable|disable';; esac
command -v systemctl >/dev/null
systemctl --user show-environment >/dev/null || die 'Start the user systemd session first.'
if [[ $mode == status ]]; then
  failed=0
  for slot in 2 3 4 5; do
    printf 'LENOVO-%s: ' "$slot"
    systemctl --user is-active "mumix-v1-listener@$slot.service" || failed=1
  done
  exit "$failed"
fi
if [[ $mode != setup ]]; then
  [[ -f $service ]] || die 'Run setup first.'
  units=()
  for slot in 2 3 4 5; do
    units+=("mumix-v1-listener@$slot.service")
  done
  case "$mode" in
    start|stop|restart) systemctl --user "$mode" "${units[@]}" ;;
    enable) systemctl --user enable --now "${units[@]}" ;;
    disable) systemctl --user disable --now "${units[@]}" ;;
  esac
  exit
fi
[[ -t 0 && -t 1 ]] || die 'Interactive terminal required.'
[[ -z ${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${DOCKER_CONFIG:-} ]] || die 'Use the existing local Docker context.'
[[ $(docker context inspect --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]] || die 'Local dedicated Docker socket required.'
docker info >/dev/null
docker compose version >/dev/null
[[ ! -e $home && ! -L $home && ! -e $service && ! -L $service ]] ||
  die 'An existing or partial installation was found. Inspect it; do not overwrite credentials.'
printf '%s\n' 'Use only trusted revisions on a dedicated WSL host, preferably a private repository.'
printf '%s\n' 'The existing LENOVO runner must have label mumix-v1-wsl and remain registered.'
read -rp 'Type ADD 4 to register LENOVO-2 through LENOVO-5: ' confirmation
[[ $confirmation == 'ADD 4' ]] || die 'Cancelled.'
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"; unset token' EXIT
curl --fail --silent --show-error --location --retry 3 --connect-timeout 20 --max-time 300 \
  --proto '=https' --proto-redir '=https' \
  https://github.com/actions/runner/releases/download/v2.338.2/actions-runner-linux-x64-2.338.2.tar.gz \
  -o "$tmp/runner.tar.gz"
printf '%s  %s\n' baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40 "$tmp/runner.tar.gz" | sha256sum -c
mkdir -m 700 "$home"
read -rsp 'GitHub repository runner registration token: ' token
printf '\n'
[[ $token =~ ^[A-Za-z0-9_-]{10,256}$ ]] || die 'Invalid registration token format.'
for slot in 2 3 4 5; do
  directory="$home/$slot"
  mkdir -m 700 "$directory"
  tar -xzf "$tmp/runner.tar.gz" -C "$directory" --no-same-owner --no-same-permissions
  (
    cd "$directory"
    test "$(./bin/Runner.Listener --version)" = 2.338.2
    ./config.sh --unattended --url https://github.com/MuhammadMuhidin/mumix-platform \
      --token "$token" --name "LENOVO-$slot" --work _work --labels mumix-v1-wsl
  )
done
unset token
mkdir -p "$(dirname "$service")"
cat > "$service" <<'UNIT'
[Unit]
Description=MUMIX V1 WSL CI listener %i
[Service]
WorkingDirectory=%h/mumix-v1-runners/%i
ExecStart=%h/mumix-v1-runners/%i/run.sh
Restart=always
RestartSec=10
UMask=0022
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
for slot in 2 3 4 5; do
  systemctl --user start "mumix-v1-listener@$slot.service"
  systemctl --user is-active "mumix-v1-listener@$slot.service"
done
printf '%s\n' 'Confirm LENOVO and the four new listeners are online in GitHub Settings > Actions > Runners.'
