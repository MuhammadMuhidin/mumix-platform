# Runtime helpers shared by the Landing and Wedding operator entry points.
existing_containers() {
  local project=$1 service container name
  shift
  for service in "$@"; do
    container=$(docker compose ps --all --quiet "$service") || return 1
    if [[ -z $container || $container == *$'\n'* ]]; then
      echo "Container $project-$service tidak ditemukan atau ambigu." >&2
      return 1
    fi
    name=$(docker inspect --format '{{.Name}}' "$container") || return 1
    if [[ $name != "/$project-$service" ]]; then
      echo "Identitas container berbeda untuk $project-$service." >&2
      return 1
    fi
    printf '%s\n' "$container"
  done
}

verify_existing() {
  local project=$1 containers container result
  shift
  containers=$(existing_containers "$project" "$@") || return 1
  while IFS= read -r container; do
    result=$(docker inspect --format '{{.Name}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}unmonitored{{end}}' "$container") || return 1
    if [[ $result != *' running healthy' ]]; then
      echo "Layanan belum sehat: ${result#/}." >&2
      return 1
    fi
    printf '%s\n' "${result#/}"
  done <<< "$containers"
}

restart_existing() {
  local project=$1 containers container state deadline
  shift
  containers=$(existing_containers "$project" "$@") || return 1
  docker compose restart --no-deps "$@" || return 1
  deadline=$((SECONDS + 180))
  while IFS= read -r container; do
    while :; do
      state=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}unmonitored{{end}}' "$container") || return 1
      [[ $state == healthy ]] && break
      if [[ $state == unmonitored ]]; then
        echo "Container $project tidak memiliki healthcheck." >&2
        return 1
      fi
      if (( SECONDS >= deadline )); then
        echo "Container $project belum sehat setelah restart." >&2
        return 1
      fi
      sleep 2
    done
  done <<< "$containers"
}
