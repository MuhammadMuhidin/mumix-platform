#!/usr/bin/env bash

configure_ci_scope() {
  case "${1:-}" in
    "")
      products=(landing cash order booking kos laundry absen)
      stages=(preflight install static unit landing cash order booking kos laundry absen shared-security)
      ;;
    landing|cash|order|booking|kos|laundry|absen)
      products=("$1")
      stages=(preflight install static unit "$1" shared-security)
      ;;
    *)
      echo "Unknown CI product: $1" >&2
      return 2
      ;;
  esac
}

ci_includes_product() {
  local product
  for product in "${products[@]}"; do
    [[ $product != "$1" ]] || return 0
  done
  return 1
}

ci_check_retained_volumes() {
  local project=$1 volume volumes expected
  case "$project" in
    cash-dev) expected='cash-(postgres|minio)' ;;
    order-dev) expected='order-(postgres|minio)' ;;
    shared-dev) expected='scanner' ;;
    *) return 2 ;;
  esac
  volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$project") || return 1
  while IFS= read -r volume; do
    [[ -z $volume ]] && continue
    [[ $volume =~ ^mumix-ci-[a-f0-9]{24}-${expected}$ ]] || {
      echo "Existing $project volume: $volume" >&2; return 1;
    }
    [[ $(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}}' "$volume") == "$project" ]] || return 1
  done <<<"$volumes"
}
