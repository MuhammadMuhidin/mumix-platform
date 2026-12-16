#!/usr/bin/env bash
# GitHub runner host hook: refuse a dirty/misconfigured slot before checkout.
set -euo pipefail
[[ -n ${MUMIX_WSL_SLOT:-} ]] || exit 2
exec bash "$HOME/.config/mumix-ci/wsl-slot-check.sh" "$MUMIX_WSL_SLOT" empty
