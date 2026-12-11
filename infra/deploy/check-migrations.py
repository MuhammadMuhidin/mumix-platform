"""Source-only migration contracts. Production database guards remain authoritative."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
GROUPS = {
    "cash": "apps/cash/prisma/migrations",
    "order": "apps/order/prisma/migrations",
    "booking": "apps/booking/db/migrations",
    **{
        f"wedding/{service}": f"apps/wedding/services/{service}-service/prisma/migrations"
        for service in ("auth", "order", "invitation", "media")
    },
}


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])


def paths_for(group, directory, paths):
    prefix = directory + "/"
    pattern = (r"[0-9]+_[a-zA-Z0-9_-]+\.sql" if group == "booking"
               else r"[0-9]+_[a-zA-Z0-9_-]+/migration\.sql")
    result = []
    for path in paths:
        if not path.startswith(prefix):
            continue
        name = path[len(prefix):]
        if name == "migration_lock.toml":
            continue
        if not re.fullmatch(pattern, name):
            raise ValueError(f"{group}: unexpected migration path: {path}")
        result.append(path)
    result.sort()
    if not result:
        raise ValueError(f"{group}: no migration files")
    return result


def check(root, base):
    # Compare committed trees, not a mutable working-tree manifest.
    git(root, "rev-parse", "--verify", base + "^{commit}")
    head_paths = git(root, "ls-tree", "-r", "--name-only", "HEAD").decode().splitlines()
    base_paths = git(root, "ls-tree", "-r", "--name-only", base).decode().splitlines()
    for group, directory in GROUPS.items():
        current = paths_for(group, directory, head_paths)
        previous = paths_for(group, directory, base_paths)
        if current[:len(previous)] != previous:
            raise ValueError(f"{group}: migrations on main must remain an ordered prefix")
        for path in previous:
            if git(root, "rev-parse", f"{base}:{path}") != git(root, "rev-parse", f"HEAD:{path}"):
                raise ValueError(f"{group}: existing migration changed: {path}")
        if group == "cash":
            expected = [
                hashlib.sha256(git(root, "show", f"HEAD:{path}")).hexdigest()
                + "  " + path.removeprefix("apps/cash/")
                for path in current
            ]
            manifest = git(root, "show", "HEAD:apps/cash/infra/migrations.sha256").decode().splitlines()
            if expected != manifest:
                raise ValueError("cash: SQL and reviewed migrations.sha256 differ")
        print(f"{group}: migration contract OK ({len(current)} files)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, help="Trusted main branch commit/ref")
    args = parser.parse_args()
    try:
        check(ROOT, args.base)
    except (ValueError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Migration contract failed: {exc}")
