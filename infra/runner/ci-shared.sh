#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
# Shared contract tests contain mocked hosted/local environments. Do not leak
# live WSL scanner settings into those fixtures.
unset MUMIX_CI_PARALLEL MUMIX_CI_SCANNER_NETWORK MUMIX_CI_SCANNER_IMAGE MUMIX_CI_SCANNER_PORT MUMIX_CI_DAEMON_ID MUMIX_FULL_WORKER
while IFS= read -r -d '' script; do
  case "$script" in *.sh) bash -n "$script" ;; *.mjs) node --check "$script" ;; esac
done < <(git ls-files -z -- infra packages design-system .github/scripts)
python3 -B - <<'PY'
import ast, subprocess
from pathlib import Path
for raw in subprocess.check_output(["git", "ls-files", "-z", "--", "infra", "packages", "design-system", ".github/scripts"]).split(b"\0"):
    if raw.endswith(b".py"):
        path = Path(raw.decode())
        ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
PY
python3 -B design-system/sync-brand.py --check
python3 -B packages/shared-smtp/sync.py --check
node --test packages/shared-smtp/*.test.mjs
python3 -B packages/shared-platform/sync.py --check
node --test packages/shared-platform/security.test.mjs
python3 -B infra/docker/check-node-bases.py
python3 -B infra/deploy/test-no-published-ports.py
python3 -B infra/deploy/test-resources.py
python3 -B infra/deploy/test-resource-adjust.py
python3 -B infra/deploy/test-migration-backup.py
python3 -B infra/deploy/check-migrations.py --base refs/remotes/origin/main
python3 -B infra/deploy/test-migration-contract.py
python3 -B infra/deploy/test-doctor.py
python3 -B infra/deploy/test-public-health.py
python3 -B infra/deploy/test-operator-state.py
python3 -B infra/deploy/test-platform-audit.py
python3 -B infra/deploy/test-cleanup.py
python3 -B infra/deploy/test-business-backup.py
python3 -B infra/deploy/test-archive-verify.py
python3 -B infra/deploy/test-archive-publish.py
python3 -B infra/deploy/test-restore-drill.py
python3 -B infra/deploy/test-backup-export.py
python3 -B infra/deploy/test-database-security.py
python3 -B .github/scripts/test-detect-changes.py
python3 -B .github/scripts/test-ci-flow.py
python3 -B .github/scripts/test-cash-runtime.py
python3 -B infra/deploy/test-admin-credentials.py
python3 -B infra/deploy/test-operator-config.py
python3 -B infra/deploy/test-fresh-deploy.py
python3 -B infra/deploy/test-operations.py
python3 -B infra/deploy/test-make-contract.py
python3 -B infra/deploy/test-smtp-config.py
python3 -B infra/runner/test-contract.py
