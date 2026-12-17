"""Run a bounded PostgreSQL restore drill in an isolated disposable container."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import time
import uuid

spec = importlib.util.spec_from_file_location("archive_verify", Path(__file__).with_name("archive-verify.py"))
archive_verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive_verify)
ROLES = {"order": ("order_migrator", "order_control", "order_tenant"),
         "booking": ("booking_migrator", "booking_control", "booking_tenant", "booking_public", "booking_runtime"),
         "cash": ("cash_migrator", "cash_control", "cash_tenant", "cash_public"),
          **{p: (p+"_migrator", p+"_control", p+"_tenant") for p in ("kos", "laundry", "absen")}}
QUERIES = {
    "order": "SELECT migration_name||':'||checksum FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL UNION ALL SELECT 'FAILED:'||migration_name FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL ORDER BY 1",
    **{p: "SELECT COALESCE(json_object_agg(name,sha),'{}'::json) FROM public.schema_migrations" for p in ("booking", "kos", "laundry", "absen")},
    "cash": "SELECT CASE WHEN finished_at IS NULL THEN 'FAILED:'||migration_name ELSE checksum||'  prisma/migrations/'||migration_name||'/migration.sql' END FROM public._prisma_migrations WHERE rolled_back_at IS NULL ORDER BY migration_name",
}
IMAGE = re.compile(r"sha256:[a-f0-9]{64}")
ARCHIVE = re.compile(r"[0-9]{8}T[0-9]{6}(?:[0-9]{6})?Z-([a-f0-9]{64})\.tar")
SCRIPT = r'''
set -eu
umask 077
work=$(mktemp -d)
export PGHOST="$work" PGUSER=postgres PGPORT=5432
initdb --auth=trust -U postgres -D "$work/db" >/dev/null
pg_ctl -D "$work/db" -l "$work/postgres.log" -o "-k $work -c listen_addresses= -p 5432" -w start >/dev/null
trap 'pg_ctl -D "$work/db" -m fast -w stop >/dev/null 2>&1 || true' EXIT
database=$1
query=$2
shift 2
for role do
    psql -X -v ON_ERROR_STOP=1 -d postgres -c "CREATE ROLE $role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS" >/dev/null
done
createdb "$database"
pg_restore --exit-on-error --single-transaction --dbname="$database" >/dev/null
psql -XAt -v ON_ERROR_STOP=1 -d "$database" -c "$query"
'''


def validate_source(path):
    info = path.lstat()
    match = ARCHIVE.fullmatch(path.name)
    if (not path.is_absolute() or not match or not stat.S_ISREG(info.st_mode)
            or info.st_uid != os.getuid() or info.st_mode & 0o077):
        raise ValueError("archive must be a private, explicitly selected local backup")
    with path.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if actual != match[1]:
        raise ValueError("archive filename checksum mismatch")


def docker_args(product, image, name):
    if product not in ROLES or not IMAGE.fullmatch(image):
        raise ValueError("unsupported product or invalid engine ID")
    return ["docker", "run", "--rm", "-i", "--name", name,
            "--label", f"org.mumix.restore-drill={name}",
            "--network", "none", "--pull", "never", "--no-healthcheck",
            "--user", "postgres",
            "--log-driver", "none", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges", "--memory", "768m",
            "--cpus", "0.5", "--pids-limit", "128",
            "--entrypoint", "/bin/sh", image, "-ec", SCRIPT,
            "restore-drill", product, QUERIES[product], *ROLES[product]]


def history_matches(product, output, expected):
    return (output.splitlines() if product in ("order", "cash") else json.loads(output)) == expected


def cleanup(name):
    result = subprocess.run(["docker", "container", "inspect", "--format",
                             '{{.Id}} {{index .Config.Labels "org.mumix.restore-drill"}}', name],
                            capture_output=True, text=True, timeout=20)
    if result.returncode:
        return
    parts = result.stdout.split()
    if len(parts) != 2 or not re.fullmatch(r"[a-f0-9]{64}", parts[0]) or parts[1] != name:
        raise ValueError("unexpected drill container identity; cleanup refused")
    subprocess.run(["docker", "container", "rm", "-f", "-v", parts[0]], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)


def drill(product, path, image):
    validate_source(path)
    details = archive_verify.verify_archive(path, product)
    name = "mumix-restore-drill-" + uuid.uuid4().hex
    args = docker_args(product, image, name)
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="mumix-restore-drill-") as folder:
        dump = Path(folder) / "database.dump"
        with tarfile.open(path, "r:") as archive:
            manifest = archive_verify.json_member(archive, "manifest.json")
            expected = manifest["schema"]
            with archive.extractfile("database.dump") as src, dump.open("xb") as dst:
                os.chmod(dump, 0o600)
                shutil.copyfileobj(src, dst)
        with dump.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != manifest["database"]:
                raise ValueError("staged database checksum mismatch")
            stream.seek(0)
            try:
                result = subprocess.run(args, stdin=stream, capture_output=True, text=True, timeout=1800)
                if result.returncode or not history_matches(product, result.stdout.strip(), expected):
                    raise ValueError("restore or migration history verification failed")
            finally:
                cleanup(name)
    return {"product": product, "status": "PASS", "database_restore": "verified",
            "migration_history": "matched", "object_count": details["object_count"],
            "elapsed_seconds": round(time.monotonic() - started, 2),
            "scope": "isolated PostgreSQL restore and archive object checksums; object-store restore, application, secrets and full RTO not tested"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", choices=tuple(ROLES))
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--image", required=True)
    args = parser.parse_args()
    if os.environ.get("DRILL_CONFIRM") != "1":
        parser.error("DRILL_CONFIRM=1 required; use a disposable non-production host")
    try:
        print(json.dumps(drill(args.product, args.archive, args.image)))
    except (OSError, ValueError, KeyError, TypeError, tarfile.TarError, subprocess.SubprocessError):
        print(json.dumps({"product":args.product,"status":"FAIL",
                          "reason":"restore drill failed; inspect disposable host without exposing archive contents"}))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
