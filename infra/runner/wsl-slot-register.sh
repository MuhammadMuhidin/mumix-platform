#!/usr/bin/env bash
# Run as the matching dedicated Linux slot account; never as root.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
slot=${1:-}
mode=${2:-interactive}
source_dir=$PWD
case "$mode" in interactive|--token-stdin|--resume) ;; *) exit 2 ;; esac
bash wsl-slot-check.sh "$slot" empty
runner="$HOME/actions-runner"
service="$HOME/.config/systemd/user/mumix-runner.service"
if [[ $mode == --resume ]]; then
  [[ -d $runner && -f $runner/.runner && -x $runner/run.sh ]] || { echo 'No complete registered runner to resume.' >&2; exit 1; }
  python3 - "$runner/.runner" "$slot" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as stream:
    config = json.load(stream)
if config.get("agentName") != "mumix-wsl-" + sys.argv[2] or config.get("workFolder") != "_work":
    sys.exit("Existing runner identity/work folder differs.")
PY
else
  [[ ! -e $runner && ! -e $service ]] || { echo 'Runner or service already exists; inspect it first.' >&2; exit 1; }
  if [[ $mode == interactive ]]; then
    [[ -t 0 && -t 1 ]] || { echo 'Interactive terminal required.' >&2; exit 1; }
  fi
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"; unset token' EXIT
  curl --fail --silent --show-error --location --retry 3 --connect-timeout 20 --max-time 300 \
    --proto '=https' --proto-redir '=https' \
    https://github.com/actions/runner/releases/download/v2.338.2/actions-runner-linux-x64-2.338.2.tar.gz \
    -o "$tmp/runner.tar.gz"
  printf '%s  %s\n' baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40 "$tmp/runner.tar.gz" | sha256sum -c
  mkdir -m 700 "$runner"
  tar -xzf "$tmp/runner.tar.gz" -C "$runner" --no-same-owner --no-same-permissions
  cd "$runner"
  test "$(./bin/Runner.Listener --version)" = 2.338.2
  if [[ $mode == interactive ]]; then
    read -rsp 'GitHub repository runner registration token: ' token
    printf '\n'
  else
    IFS= read -r token
  fi
  [[ $token =~ ^[A-Za-z0-9_-]{10,256}$ ]] || exit 2
  ./config.sh --unattended --url https://github.com/MuhammadMuhidin/mumix-platform \
    --token "$token" --name "mumix-wsl-$slot" --work _work \
    --labels "mumix-v1-wsl-$slot"
  unset token
fi
# Install the pre-job check outside the checkout so residual state is detected
# before actions/checkout can remove its diagnostic metadata.
hooks="$HOME/.config/mumix-ci"
mkdir -p -m 700 "$hooks" "$(dirname "$service")"
install -m 0700 "$source_dir/wsl-slot-check.sh" "$hooks/wsl-slot-check.sh"
install -m 0700 "$source_dir/wsl-job-start.sh" "$hooks/job-start.sh"
unit=$(mktemp)
cat > "$unit" <<EOF
[Unit]
Description=MUMIX dedicated WSL CI runner ($slot)
Requires=docker.service
After=docker.service network-online.target
[Service]
WorkingDirectory=%h/actions-runner
ExecStart=%h/actions-runner/run.sh
Environment=MUMIX_WSL_SLOT=$slot
Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=%h/.config/mumix-ci/job-start.sh
Restart=always
RestartSec=10
UMask=0022
[Install]
WantedBy=default.target
EOF
# Never silently replace a customized service or restart an active listener.
if [[ -e $service ]] && ! cmp -s "$unit" "$service"; then
  rm -f "$unit"
  echo 'Existing runner unit differs; stop and review it before migration.' >&2
  exit 1
fi
install -m 0600 "$unit" "$service"
rm -f "$unit"
systemctl --user daemon-reload
systemctl --user enable --now mumix-runner.service
systemctl --user --no-pager is-active mumix-runner.service
