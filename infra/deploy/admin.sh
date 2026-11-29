#!/usr/bin/env bash
# Source this helper in an operator script; never print or persist the password.
read_admin_credentials() {
  local minimum=$1 maximum=$2
  if [[ -z ${ADMIN_EMAIL:-} ]]; then
    read -r -p 'Email Admin: ' ADMIN_EMAIL
  fi
  if [[ -z ${ADMIN_PASSWORD:-} ]]; then
    read -rs -p "Kata sandi Admin (minimal $minimum karakter): " ADMIN_PASSWORD
    printf '\n'
  fi
  if [[ -z $ADMIN_EMAIL || ${#ADMIN_PASSWORD} -lt $minimum || ${#ADMIN_PASSWORD} -gt $maximum ]]; then
    echo "Email Admin dan kata sandi $minimum–$maximum karakter diperlukan." >&2
    return 1
  fi
  export ADMIN_EMAIL ADMIN_PASSWORD
}
