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
  "${dc[@]}" up -d --no-build --pull never --force-recreate runner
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
    printf '%s\n' 'CPU 1; RAM/swap limit 3072 MiB; PID 512; workspace tmpfs 2560 MiB.' 'Token diminta setiap start, tidak disimpan di host.'
    ;;
  deploy|update)
    assert_idle
    "${dc[@]}" build --pull runner
    echo 'Image runner tersedia; belum diregistrasi atau dijalankan.'
    ;;
  start) start ;;
  stop|remove) "${dc[@]}" down --remove-orphans ;;
  status) "${dc[@]}" ps --all ;;
  logs) "${dc[@]}" logs --tail=100 runner ;;
  *) die 'Action runner tidak dikenal.' ;;
esac
