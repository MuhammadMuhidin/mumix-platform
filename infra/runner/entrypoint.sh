#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$(id -u)" = 1001
test ! -S /var/run/docker.sock
test "$(node --version)" = v24.22.3
test "$(pnpm --version)" = 11.25.0
# The writable root, registration data, checkout and dependencies live on bounded tmpfs.
cp -a --no-preserve=ownership /opt/runner-seed/. /home/runner/
cd /home/runner
# The operator transfers a one-hour registration token through stdin, not Docker env.
deadline=$((SECONDS + 300))
while [[ ! -f .registration-token ]]; do
  if ((SECONDS >= deadline)); then echo 'Registration token timeout.' >&2; exit 1; fi
  sleep 1
done
IFS= read -r token < .registration-token
rm -f .registration-token
[[ "$token" =~ ^[A-Za-z0-9_-]{10,256}$ ]] || exit 2
./config.sh --unattended --url https://github.com/MuhammadMuhidin/mumix-platform \
  --token "$token" --name "mumix-ci-$(date +%s)" --work _work \
  --no-default-labels --labels mumix-ci-light --ephemeral --disableupdate
unset token
# Includes queue wait and job execution. A completed ephemeral runner exits after one job.
exec timeout --signal=TERM --kill-after=30s 180m ./run.sh
