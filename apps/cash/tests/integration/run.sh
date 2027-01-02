#!/bin/sh
set -eu

# Signup delivery yields to other due mail; run it before unrelated fixtures queue mail.
node --import tsx --test --test-concurrency=1 tests/integration/signup*.test.ts

set --
for file in tests/integration/*.test.ts; do
  case "$file" in
    tests/integration/signup*.test.ts) ;;
    *) set -- "$@" "$file" ;;
  esac
done
node --import tsx --test --test-concurrency=1 "$@"
