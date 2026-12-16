#!/usr/bin/env bash
# Run interactively as the matching dedicated Linux slot account, never as root.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
slot=${1:-}
bash wsl-slot-check.sh "$slot"
[[ -t 0 && -t 1 ]] || { echo 'Interactive terminal required.' >&2; exit 1; }
runner="$HOME/actions-runner"
service="$HOME/.config/systemd/user/mumix-runner.service"
[[ ! -e $runner && ! -e $service ]] || { echo 'Runner or service already exists; inspect it first.' >&2; exit 1; }
mkdir -m 700 "$runner"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"; unset token' EXIT
curl --fail --silent --show-error --location --retry 3 --connect-timeout 20 --max-time 300 \
  --proto '=https' --proto-redir '=https' \
  https://github.com/actions/runner/releases/download/v2.338.2/actions-runner-linux-x64-2.338.2.tar.gz \
  -o "$tmp/runner.tar.gz"
printf '%s  %s\n' baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40 "$tmp/runner.tar.gz" | sha256sum -c
tar -xzf "$tmp/runner.tar.gz" -C "$runner" --no-same-owner --no-same-permissions
cd "$runner"
test "$(./bin/Runner.Listener --version)" = 2.338.2
read -rsp 'GitHub repository runner registration token: ' token
printf '\n'
[[ $token =~ ^[A-Za-z0-9_-]{10,256}$ ]] || exit 2
./config.sh --unattended --url https://github.com/MuhammadMuhidin/mumix-platform \
  --token "$token" --name "mumix-wsl-$slot" --work _work \
  --labels "mumix-v1-wsl-$slot"
unset token
mkdir -p "$(dirname "$service")"
cat > "$service" <<EOF
[Unit]
Description=MUMIX dedicated WSL CI runner ($slot)
Requires=docker.service
After=docker.service network-online.target
[Service]
WorkingDirectory=%h/actions-runner
ExecStart=%h/actions-runner/run.sh
Restart=on-failure
RestartSec=10
UMask=0077
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now mumix-runner.service
systemctl --user --no-pager status mumix-runner.service
