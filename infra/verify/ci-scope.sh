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
