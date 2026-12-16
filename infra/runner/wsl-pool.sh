#!/usr/bin/env bash
# Administrative provisioning only, never executed by a workflow.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
die(){ printf 'WSL pool: %s\n' "$*" >&2; exit 1; }
repo=MuhammadMuhidin/mumix-platform
mode=${1:-status}
slots=(landing order booking cash)
[[ $(id -u) != 0 ]] || die 'Run from your normal WSL administrator account, not sudo/root.'
case "$mode" in setup|status) ;; *) die 'Usage: bash infra/runner/wsl-pool.sh setup|status';; esac
for cmd in gh sudo python3 systemctl loginctl docker ss; do command -v "$cmd" >/dev/null || die "Install $cmd first."; done
[[ $(gh api "repos/$repo" --jq '.private') == true ]] || die 'Make the repository private before using self-hosted runners.'
[[ $(gh api "repos/$repo" --jq '.permissions.admin') == true ]] || die 'Authenticate gh with repository administrator access.'
registry(){
  gh api --paginate "repos/$repo/actions/runners?per_page=100" --jq '.runners[] | [.name,.status,(.busy|tostring),(.labels|map(.name)|join(","))] | @tsv'
}
verify_registry(){
  local rows=$1 slot
  for slot in "${slots[@]}"; do
    printf '%s\n' "$rows" | awk -F '\t' -v name="mumix-wsl-$slot" -v label="mumix-v1-wsl-$slot" '
      $1 == name || index("," $4 ",", "," label ",") {
        total++
        if ($1 == name && $2 == "online" && index("," $4 ",", "," label ",")) ready++
      }
      END { exit !(total == 1 && ready == 1) }
    ' || return 1
  done
}
if [[ $mode == status ]]; then
  rows=$(registry)
  printf 'NAME\tSTATUS\tBUSY\tLABELS\n%s\n' "$rows"
  verify_registry "$rows" || die 'Expected four unique online runner slots.'
  exit
fi
[[ -t 0 && -t 1 ]] || die 'Interactive terminal required.'
grep -qi microsoft /proc/sys/kernel/osrelease || die 'Use the dedicated WSL2 host.'
[[ $(uname -m) == x86_64 && $(ps -p 1 -o comm=) == systemd && $(stat -fc %T /sys/fs/cgroup) == cgroup2fs ]] || die 'WSL x64 with systemd/cgroup v2 required.'
for cmd in dockerd-rootless-setuptool.sh newuidmap newgidmap slirp4netns git curl make findmnt; do
  command -v "$cmd" >/dev/null || die "Install $cmd first."
done
docker compose version >/dev/null || die 'Docker Compose plugin required.'
# Refuse obvious access to Windows volumes/interop. Review custom mounts,
# secrets and private network reachability independently.
windows_mounts=$(findmnt -rn -o TARGET,FSTYPE | awk '$1 ~ /^\/mnt\/[a-z](\/|$)/ {print}')
[[ -z $windows_mounts ]] || die 'Disable Windows drive automount in the dedicated CI distribution.'
if [[ -r /proc/sys/fs/binfmt_misc/WSLInterop ]] && grep -q '^enabled' /proc/sys/fs/binfmt_misc/WSLInterop; then
  die 'Disable Windows interop in the dedicated CI distribution.'
fi
printf 'Resources visible to WSL:\n'
printf 'CPUs: %s\n' "$(nproc)"
free -h
df -h "$HOME"
printf '%s\n' 'Four independent daemons may use significant RAM and disk; verify headroom and no old CI running.'
read -rp 'Type DEDICATED CI to confirm private, reviewed, isolated non-production WSL: ' confirmation
[[ $confirmation == 'DEDICATED CI' ]] || die 'Setup cancelled.'
sudo -v
tmp=$(mktemp -d /tmp/mumix-wsl-pool.XXXXXX)
chmod 755 "$tmp"
trap 'rm -rf -- "$tmp"' EXIT
for script in wsl-slot-check.sh wsl-slot-register.sh wsl-job-start.sh; do
  install -m 0555 "$script" "$tmp/$script"
done
as_slot(){
  local user=$1 uid=$2
  shift 2
  sudo -H -u "$user" -- env -i HOME="/home/$user" USER="$user" LOGNAME="$user" \
    PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    XDG_RUNTIME_DIR="/run/user/$uid" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" \
    bash -c 'cd "$HOME"; exec "$@"' _ "$@"
}
declare -A ids
for slot in "${slots[@]}"; do
  user="mumix-ci-$slot"
  if ! id "$user" >/dev/null 2>&1; then
    sudo useradd -m -s /bin/bash "$user"
    sudo chmod 700 "/home/$user"
  fi
  uid=$(id -u "$user")
  [[ $uid -ge 1000 && $(getent passwd "$user" | cut -d: -f6) == "/home/$user" ]] || die "Unexpected identity: $user"
  sudo test ! -L "/home/$user"
  [[ $(sudo stat -c '%u %a' "/home/$user") == "$uid 700" ]] || die "Private slot home required: $user"
  for group in $(id -Gn "$user"); do
    case "$group" in docker|sudo|wheel|adm) die "Privileged group on $user: $group";; esac
  done
  ids[$slot]=$uid
done
# Every slot must own at least one 65536-ID mapping, without overlaps.
python3 - <<'PY'
import pwd
from pathlib import Path
users = {f"mumix-ci-{p}": str(pwd.getpwnam(f"mumix-ci-{p}").pw_uid)
         for p in ("landing", "order", "booking", "cash")}
for path in ("/etc/subuid", "/etc/subgid"):
    entries = []
    for line in Path(path).read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        name, start, count = line.split(":")
        start, count = int(start), int(count)
        if count <= 0 or start < 65536:
            raise SystemExit(f"Unsafe mapping in {path}: {name}")
        entries.append((name, start, start + count))
    for user, uid in users.items():
        own = [(i, start, end) for i, (name, start, end) in enumerate(entries) if name in (user, uid)]
        if not any(end - start >= 65536 for _, start, end in own):
            raise SystemExit(f"Missing >=65536 subordinate IDs for {user} in {path}")
        for index, start, end in own:
            if any(index != i and start < right and left < end
                   for i, (_, left, right) in enumerate(entries)):
                raise SystemExit(f"Overlapping mapping for {user} in {path}")
PY
printf '[Service]\nDelegate=cpu cpuset io memory pids\n' > "$tmp/delegate.conf"
for slot in "${slots[@]}"; do
  uid=${ids[$slot]}
  dir="/etc/systemd/system/user@$uid.service.d"
  file="$dir/90-mumix-ci-delegate.conf"
  sudo install -d -m 0755 "$dir"
  if sudo test -e "$file"; then
    sudo cmp -s "$tmp/delegate.conf" "$file" || die "Existing delegation override differs: $file"
  else
    sudo install -m 0644 "$tmp/delegate.conf" "$file"
  fi
done
sudo systemctl daemon-reload
probe='node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530'
for slot in "${slots[@]}"; do
  user="mumix-ci-$slot"; uid=${ids[$slot]}
  sudo loginctl enable-linger "$user"
  sudo systemctl start "user@$uid.service"
  if ! as_slot "$user" "$uid" systemctl --user cat docker.service >/dev/null 2>&1; then
    as_slot "$user" "$uid" dockerd-rootless-setuptool.sh install --force
  else
    as_slot "$user" "$uid" systemctl --user enable --now docker.service
  fi
  as_slot "$user" "$uid" docker context use rootless
  as_slot "$user" "$uid" bash "$tmp/wsl-slot-check.sh" "$slot" empty ||
    die "Slot $slot not ready; if delegation changed on an existing user service, stop its jobs before restarting user@$uid.service."
  as_slot "$user" "$uid" docker pull "$probe"
  as_slot "$user" "$uid" docker run --rm --network none --memory=128m --cpus=0.25 --pids-limit=64 "$probe" sh -ec '
    test "$(cat /sys/fs/cgroup/memory.max)" = 134217728
    test "$(cat /sys/fs/cgroup/pids.max)" = 64
    awk '\''$1 != "max" && $2 > 0 && $1*4 == $2 {ok=1} END {exit !ok}'\'' /sys/fs/cgroup/cpu.max
  '
  as_slot "$user" "$uid" bash "$tmp/wsl-slot-check.sh" "$slot" empty
done
# All four Docker daemons have passed their smoke tests before registering.
for slot in "${slots[@]}"; do
  user="mumix-ci-$slot"; uid=${ids[$slot]}
  existing=$(registry | awk -F '\t' -v name="mumix-wsl-$slot" -v label="mumix-v1-wsl-$slot" \
    '$1==name || ("," $4 ",") ~ ("," label ",") {print}')
  if [[ -n $existing ]]; then
    [[ $(printf '%s\n' "$existing" | wc -l) == 1 ]] || die "Duplicate runner identity/label for $slot"
    printf '%s\n' "$existing" | awk -F '\t' -v name="mumix-wsl-$slot" -v label="mumix-v1-wsl-$slot" \
      '$1==name && $3=="false" && ("," $4 ",") ~ ("," label ",") {ok=1} END {exit !ok}' ||
      die "Conflicting or busy remote runner: $slot"
    as_slot "$user" "$uid" bash "$tmp/wsl-slot-register.sh" "$slot" --resume
  else
    # Only the short-lived registration token reaches the slot, not the gh credential.
    gh api --method POST "repos/$repo/actions/runners/registration-token" --jq .token |
      as_slot "$user" "$uid" bash "$tmp/wsl-slot-register.sh" "$slot" --token-stdin
  fi
done
# Allow listeners time to connect; never report setup success with missing/offline slots.
for ((attempt=1;attempt<=30;attempt++)); do
  rows=$(registry)
  if verify_registry "$rows"; then
    printf 'NAME\tSTATUS\tBUSY\tLABELS\n%s\n' "$rows"
    printf '%s\n' 'All four dedicated runner slots are online. Keep this WSL instance alive.'
    exit 0
  fi
  sleep 2
done
printf 'NAME\tSTATUS\tBUSY\tLABELS\n%s\n' "$rows"
die 'Not all four runner slots are online; inspect user services and rerun setup/status.'
