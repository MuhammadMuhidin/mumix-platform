#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
dc=(docker compose --env-file /dev/null --project-name mumix-ci --file docker-compose.yml)
die(){ echo "$*" >&2; exit 1; }
assert_idle(){
  if docker container inspect mumix-ci-runner >/dev/null 2>&1; then
    [[ "$(docker container inspect -f '{{.State.Running}}' mumix-ci-runner)" == false ]] || die 'Runner masih aktif. Hentikan dahulu.'
  fi
}
load_resources(){
  local values
  values=$(python3 -B runner_config.py values) || return 1
  read -r RUNNER_CPU RUNNER_MEMORY POSTGRES_CPU POSTGRES_MEMORY REDIS_CPU REDIS_MEMORY <<< "$values"
  export RUNNER_CPU RUNNER_MEMORY POSTGRES_CPU POSTGRES_MEMORY REDIS_CPU REDIS_MEMORY
  unset GITHUB_PAT
}
validate(){ "${dc[@]}" config --format json | python3 -B validate-compose.py; }
network_review(){
  if (( EUID != 0 )); then sudo -v; fi
  bash network-check.sh || die 'Firewall CI belum memenuhi kontrak; runner tidak dijalankan.'
}
image_fingerprint(){
  sha256sum Dockerfile entrypoint.sh .dockerignore | sha256sum | cut -d ' ' -f 1
}
prepare_images(){
  local desired current refs ref answer rebuild=0
  local -a missing=()
  desired=$(image_fingerprint) || return 1
  current=$(docker image inspect --format '{{index .Config.Labels "org.mumix.ci.context"}}' mumix-ci-runner:local 2>/dev/null) || current=''
  [[ "$current" == "$desired" ]] || rebuild=1
  refs=$("${dc[@]}" config --format json | python3 -c 'import json,sys; s=json.load(sys.stdin)["services"]; print(s["postgres"]["image"]); print(s["redis"]["image"])') || return 1
  while IFS= read -r ref; do
    if ! docker image inspect "$ref" >/dev/null 2>&1; then missing+=("$ref"); fi
  done <<< "$refs"
  if (( rebuild || ${#missing[@]} )); then
    echo 'Image CI hilang atau build context berubah. Build/pull awal tidak dibatasi limit runtime runner.'
    read -r -p 'Lanjutkan persiapan image CI? [y/N] ' answer || return 1
    [[ "$answer" == y || "$answer" == Y ]] || die 'Persiapan dibatalkan.'
    if (( rebuild )); then
      "${dc[@]}" build --pull --build-arg "MUMIX_CI_CONTEXT=$desired" runner || return 1
      current=$(docker image inspect --format '{{index .Config.Labels "org.mumix.ci.context"}}' mumix-ci-runner:local) || return 1
      [[ "$current" == "$desired" ]] || return 1
    fi
    for ref in "${missing[@]}"; do docker pull "$ref" || return 1; done
  else
    echo 'Image CI tersedia dan build context sesuai.'
  fi
}
smoke(){
  docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges:true \
    --user 1001:1001 --cpus "$RUNNER_CPU" --memory "$RUNNER_MEMORY" --memory-swap "$RUNNER_MEMORY" --pids-limit 512 \
    --tmpfs /home/runner:rw,exec,nosuid,nodev,size=2560m,uid=1001,gid=1001,mode=0700 \
    --tmpfs /tmp:rw,exec,nosuid,nodev,size=256m,uid=1001,gid=1001,mode=1777 \
    --entrypoint /bin/bash mumix-ci-runner:local -euc 'test "$(id -u)" = 1001; test ! -S /var/run/docker.sock; test "$(node --version)" = v24.22.3; test "$(pnpm --version)" = 11.25.0; psql --version; ffmpeg -version >/dev/null; ffprobe -version >/dev/null; cp -a --no-preserve=ownership /opt/runner-seed/. /home/runner/; cd /home/runner; ./bin/Runner.Listener --version'
}
fixture_start(){
  "${dc[@]}" down --remove-orphans || return 1
  "${dc[@]}" up -d --no-build --pull never runner || return 1
  "${dc[@]}" up -d --no-build --pull never --wait --wait-timeout 120 postgres redis || return 1
}
fixture_check(){
  "${dc[@]}" exec -T runner bash -euc '
    test "$(id -u)" = 1001
    test ! -S /var/run/docker.sock
    test "$(PGPASSWORD=mumix-ci-disposable-fixture psql -XAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d postgres -c "SHOW cluster_name")" = mumix-ci-disposable
    node -e "const s=require(\"node:net\").connect(6379,\"127.0.0.1\"); s.setTimeout(3000); s.on(\"connect\",()=>s.write(\"PING\\r\\n\")); s.on(\"data\",b=>{if(b.toString().trim()!==\"+PONG\")process.exitCode=1;s.end()});s.on(\"timeout\",()=>s.destroy(new Error(\"redis timeout\")));"
  '
}
start(){
  [[ -t 0 ]] || die 'Gunakan terminal interaktif.'
  # Directory lock: no persistent file and no overlapping start/cleanup sessions.
  exec 9< .
  flock -n 9 || die 'Sesi runner-start lain masih aktif.'
  assert_idle
  python3 -B test-contract.py
  load_resources || die "Konfigurasi resource CI tidak valid."
  validate
  python3 -B runner_config.py check-host
  network_review
  echo 'Pastikan isolasi jaringan sudah diuji, firewall tidak berubah, dan hanya revisi terpercaya yang akan dijalankan.'
  read -r -p 'Konfirmasi review jaringan dan revisi? [y/N] ' reviewed
  [[ "$reviewed" == y || "$reviewed" == Y ]] || die 'Runner tidak diregistrasi.'
  prepare_images
  smoke
  network_review
  python3 -B runner_config.py check-host
  # PAT is read only by the host helper, never exported or passed to Docker.
  local token
  set +x
  echo 'Meminta registration token GitHub otomatis dari .env lokal.'
  token=$(python3 -B registration-token.py) || die 'Registrasi dibatalkan.'
  [[ "$token" =~ ^[A-Za-z0-9_-]{10,256}$ ]] || die 'Token tidak valid.'
  # Attached operator session: always remove runner and fixture containers after the job.
  trap '"${dc[@]}" down --remove-orphans' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
  if ! fixture_start || ! fixture_check; then
    unset token
    die 'Fixture CI gagal start; runner tidak diregistrasi.'
  fi
  # Recheck firewall after starting fixtures, before transmitting the token.
  network_review
  if ! printf '%s\n' "$token" | "${dc[@]}" exec -T runner bash -c 'umask 077; cat > /home/runner/.registration-token.tmp && mv /home/runner/.registration-token.tmp /home/runner/.registration-token'; then
    unset token
    die 'Transfer token gagal.'
  fi
  unset token
  echo 'Runner dimulai. Biarkan terminal ini terbuka; dispatch Lightweight CI dari GitHub.'
  echo 'Setelah satu job atau timeout, stack dibersihkan otomatis.'
  "${dc[@]}" logs -f runner &
  log_pid=$!
  result=$(docker wait mumix-ci-runner)
  kill "$log_pid" 2>/dev/null || :
  wait "$log_pid" 2>/dev/null || :
  [[ "$result" =~ ^[0-9]+$ ]] || die 'Runner exit status tidak valid.'
  return "$result"
}
# Functions can be loaded by the isolated contract test without running an action.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  case "${1:-}" in
    start) start ;;
    stop) "${dc[@]}" down --remove-orphans ;;
    *) die 'Gunakan make runner-start atau make runner-stop.' ;;
  esac
fi
