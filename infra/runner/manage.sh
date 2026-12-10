#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
dc=(docker compose --project-name mumix-ci --file docker-compose.yml)
die(){ echo "$*" >&2; exit 1; }
assert_idle(){
  if docker container inspect mumix-ci-runner >/dev/null 2>&1; then
    [[ "$(docker container inspect -f '{{.State.Running}}' mumix-ci-runner)" == false ]] || die 'Runner masih aktif. Hentikan dahulu.'
  fi
}
start(){
  # Fail closed: no registration or untrusted job before host-network review and rules.
  [[ "${RUNNER_NETWORK_REVIEWED:-}" == 1 ]] || die 'Review jaringan CI terlebih dahulu; lihat infra/runner/README.md.'
  bash network-check.sh || die 'Firewall CI belum memenuhi kontrak; runner tidak dijalankan.'
  [[ -t 0 ]] || die 'Gunakan terminal interaktif.'
  assert_idle
  docker image inspect mumix-ci-runner:local >/dev/null || die 'Jalankan make runner-deploy dahulu.'
  read -rs -p 'GitHub registration token (sekali pakai): ' token
  printf '\n'
  [[ "$token" =~ ^[A-Za-z0-9_-]{10,256}$ ]] || die 'Token tidak valid.'
  "${dc[@]}" down --remove-orphans
  "${dc[@]}" up -d --no-build --pull never runner
  if ! "${dc[@]}" up -d --no-build --pull never --wait --wait-timeout 120 postgres redis; then
    unset token
    "${dc[@]}" down --remove-orphans
    die 'Fixture CI gagal start; runner tidak diregistrasi.'
  fi
  if ! printf '%s\n' "$token" | "${dc[@]}" exec -T runner bash -c 'umask 077; cat > /home/runner/.registration-token.tmp && mv /home/runner/.registration-token.tmp /home/runner/.registration-token'; then
    unset token
    "${dc[@]}" down
    die 'Transfer token gagal.'
  fi
  unset token
  echo 'Runner dimulai. Pantau make runner-logs dan halaman GitHub Runners.'
}
case "${1:-}" in
  config)
    "${dc[@]}" config --quiet
    printf '%s\n' 'Runner 1 CPU/3072 MiB; PostgreSQL 0.5 CPU/512 MiB; Redis 0.1 CPU/128 MiB; tanpa swap tambahan.' 'Token diminta setiap start, tidak disimpan di host.'
    ;;
  deploy|update)
    assert_idle
    "${dc[@]}" build --pull runner
    "${dc[@]}" pull postgres redis
    echo 'Image runner tersedia; belum diregistrasi atau dijalankan.'
    ;;
  smoke)
    assert_idle
    docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges:true \
      --user 1001:1001 --cpus 1 --memory 3072m --memory-swap 3072m --pids-limit 512 \
      --tmpfs /home/runner:rw,exec,nosuid,nodev,size=2560m,uid=1001,gid=1001,mode=0700 \
      --tmpfs /tmp:rw,exec,nosuid,nodev,size=256m,uid=1001,gid=1001,mode=1777 \
      --entrypoint /bin/bash mumix-ci-runner:local -euc 'test "$(id -u)" = 1001; test ! -S /var/run/docker.sock; test "$(node --version)" = v24.22.3; test "$(pnpm --version)" = 11.25.0; psql --version; cp -a --no-preserve=ownership /opt/runner-seed/. /home/runner/; cd /home/runner; ./bin/Runner.Listener --version'
    ;;
  start) start ;;
  stop|remove) "${dc[@]}" down --remove-orphans ;;
  status) "${dc[@]}" ps --all ;;
  logs) "${dc[@]}" logs --tail=100 runner ;;
  *) die 'Action runner tidak dikenal.' ;;
esac
