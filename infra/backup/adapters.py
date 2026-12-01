"""Product inventory and snapshot adapter for a caller holding the native lock.

Never starts/stops production containers. Requires externally drained writers.
The caller must verify the active release and ensure external writers are absent.
"""
import importlib.util
import json
import os
import re
import shutil
import subprocess
from urllib.parse import urlsplit, unquote
from pathlib import Path

from archive import private_dir, private_file, require_space
from invariants import fingerprint, references

ROOT = Path(__file__).resolve().parents[2]
DOMAINS = ("AUTH", "ORDER", "INVITATION", "MEDIA")
PG_IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,62}")
BUCKET = re.compile(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]")
CONTAINER_ID = re.compile(r"[0-9a-f]{64}")
REVISION = re.compile(r"[0-9a-f]{40}")
VOLUMES = {
    "cash": {"postgres": "cash_postgres", "minio": "cash_objects"},
    "order": {"postgres": "order_postgres", "minio": "order_objects"},
    "booking": {"postgres": "booking_database", "minio": "booking_objects"},
    "wedding": {"postgres": "wedding_postgres-data", "minio": "wedding_minio-data"},
}
SERVICES = {
    "cash": {"postgres", "minio", "scanner"},
    "order": {"postgres", "minio"},
    "booking": {"postgres", "minio", "scanner"},
    "wedding": {"postgres", "minio", "redis-app", "redis-queue"},
}


def layout(product, env):
    if product not in SERVICES:
        raise ValueError("Unknown database product")
    if product == "wedding":
        databases = [env[k + "_DB_NAME"] for k in DOMAINS]
        user, bucket = "wedding_admin", "wedding-media"
    else:
        databases = [product]
        user = "postgres"
        bucket = "booking-private" if product == "booking" else env["STORAGE_BUCKET"]
    if len(set(databases)) != len(databases) or any(not PG_IDENTIFIER.fullmatch(n) for n in databases):
        raise ValueError("Unsafe database configuration")
    if not BUCKET.fullmatch(bucket):
        raise ValueError("Unsafe bucket configuration")
    return {"databases": databases, "user": user, "bucket": bucket}


def inspect_services(product, rows):
    """Pure validation of Docker inspect records, not container-name matching."""
    if product not in SERVICES:
        raise ValueError("Unknown product")
    active = {}
    for row in rows:
        labels = row["Config"]["Labels"]
        if labels.get("com.docker.compose.project") != product:
            raise ValueError("Unexpected product identity")
        if not row["State"]["Running"]:
            continue
        service = labels.get("com.docker.compose.service")
        if service not in SERVICES[product] or service in active:
            raise ValueError("Running writer, unknown service or duplicate container")
        if not CONTAINER_ID.fullmatch(row["Id"]):
            raise ValueError("Invalid container identity")
        if row["State"].get("Health", {}).get("Status", "healthy") != "healthy":
            raise ValueError("Unhealthy data service")
        active[service] = row
    if set(active) != SERVICES[product]:
        raise ValueError("Missing active data service")
    for service in ("postgres", "minio"):
        mounts = [m for m in active[service]["Mounts"] if m["Destination"] in ("/var/lib/postgresql/data", "/data")]
        if len(mounts) != 1 or mounts[0]["Type"] != "volume":
            raise ValueError("Missing canonical data volume")
        if mounts[0]["Name"] != VOLUMES[product][service]:
            raise ValueError("Volume belongs to another product")
    return active


def load_object_helper():
    # Reuse Cash implementation without modifying its live backup path.
    path = ROOT / "apps/cash/infra/object_backup.py"
    spec = importlib.util.spec_from_file_location("cash_object_backup", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def write_payload(path, data):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as stream:
        stream.write(data)


def check_standard_config(product, rows, release, env):
    """Reject backups of an edited config that no longer matches active secrets."""
    by_service = {}
    for row in rows:
        labels = row["Config"]["Labels"]
        if labels.get("com.docker.compose.project") != product:
            raise ValueError("Unexpected product config source")
        service = labels.get("com.docker.compose.service")
        if service in ("frontend", "postgres", "minio"):
            if service in by_service:
                raise ValueError("Duplicate product config source")
            by_service[service] = row
    if set(by_service) != {"frontend", "postgres", "minio"}:
        raise ValueError("Missing active product configuration")
    if by_service["frontend"]["Image"] != release["image"].split()[0]:
        raise ValueError("Frontend image does not match active release")
    live = {s: dict(item.split("=", 1) for item in row["Config"]["Env"] if "=" in item)
            for s, row in by_service.items()}
    def equal(service, name, expected):
        if not expected or live[service].get(name) != expected:
            raise ValueError("Active product config differs from backup config")
    db_keys = ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "RUNTIME_PASSWORD") if product == "booking" else (
        ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD", "PUBLIC_PASSWORD")
        if product == "cash" else ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD"))
    for name in db_keys:
        equal("postgres", name, env[name])
    equal("postgres", "POSTGRES_DB", product)
    equal("minio", "MINIO_ROOT_USER", "booking-root" if product == "booking" else env["MINIO_ROOT_USER"])
    equal("minio", "MINIO_ROOT_PASSWORD", env["MINIO_ROOT_PASSWORD"])
    urls = {"DATABASE_URL": "RUNTIME_PASSWORD"} if product == "booking" else {
        "CONTROL_DATABASE_URL": "CONTROL_PASSWORD", "TENANT_DATABASE_URL": "TENANT_PASSWORD"}
    if product == "cash":
        urls["PUBLIC_DATABASE_URL"] = "PUBLIC_PASSWORD"
    for name, key in urls.items():
        parsed = urlsplit(live["frontend"].get(name, ""))
        if parsed.scheme not in ("postgres", "postgresql") or unquote(parsed.password or "") != env[key] or parsed.path != "/" + product:
            raise ValueError("Active runtime database URL differs")
        expected_role = product + "_" + key.removesuffix("_PASSWORD").lower()
        if unquote(parsed.username or "") != expected_role or parsed.hostname != product + "-postgres":
            raise ValueError("Unexpected runtime database identity")
    if product == "booking":
        equal("frontend", "BOOKING_TOKEN_SECRET", env["BOOKING_TOKEN_SECRET"])
        equal("frontend", "S3_SECRET_KEY", env["STORAGE_PASSWORD"])
        equal("frontend", "S3_BUCKET", "booking-private")
        equal("frontend", "S3_ACCESS_KEY", "booking-app")
    else:
        for name in ("STORAGE_BUCKET", "STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY"):
            equal("frontend", name, env[name])
        if product == "cash":
            equal("frontend", "RATE_KEY", env["RATE_KEY"])


def capture_standard(product, config, release, env, payload, docker):
    """Collect DB/objects/config for Order, Booking and Cash on stopped writers.

    docker is a checked subprocess runner using the native operator's Docker context.
    This primitive is intentionally not a live backup command. It does not replace
    Cash reference/ledger verification. Wedding requires its own mc sidecar and
    Redis queue snapshot; fail closed rather than return an incomplete archive.
    """
    if product == "wedding":
        raise NotImplementedError("Wedding requires a dedicated queue and mc adapter")
    if not REVISION.fullmatch(release["revision"]):
        raise ValueError("Missing active revision")
    spec = layout(product, env)
    private_file(config)
    private_dir(payload)
    if any(payload.iterdir()):
        raise ValueError("Payload directory must be empty")

    def inspect():
        ids = docker("ps", "-aq", "--filter", "label=com.docker.compose.project=" + product,
                     stdout=subprocess.PIPE, text=True).stdout.splitlines()
        if not ids:
            raise ValueError("No product containers")
        rows = json.loads(docker("inspect", *ids, stdout=subprocess.PIPE, text=True).stdout)
        check_standard_config(product, rows, release, env)
        return inspect_services(product, rows)

    active = inspect()
    pg, storage = active["postgres"]["Id"], active["minio"]["Id"]
    for service in ("postgres", "minio"):
        for mount in active[service]["Mounts"]:
            if mount["Type"] == "volume":
                rows = json.loads(docker("volume", "inspect", mount["Name"], stdout=subprocess.PIPE, text=True).stdout)
                if len(rows) != 1 or (rows[0].get("Labels") or {}).get("com.docker.compose.project") != product:
                    raise ValueError("Data volume label mismatch")

    def exec_pg(*args, **kwargs):
        return docker("exec", "-i", "-e", "PGTZ=UTC", pg, *args, **kwargs)

    def object_dc(*args, **kwargs):
        if args[:3] != ("exec", "-T", "minio"):
            raise ValueError("Unexpected object command")
        return docker("exec", "-i", storage, *args[3:], **kwargs)

    def pg_query(db, sql, stream=None):
        args = ("psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", spec["user"], "-d", db, "-c", sql)
        if stream is not None:
            exec_pg(*args, stdout=stream)
            return None
        return exec_pg(*args, stdout=subprocess.PIPE, text=True).stdout.strip()

    def check_sessions(db):
        if pg_query(db, "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type=\x27client backend\x27 AND usename<>current_user") != "0":
            raise ValueError("Runtime database connections remain after quiesce")
    total = 0
    for db in spec["databases"]:
        check_sessions(db)
        size = exec_pg("psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", spec["user"], "-d", db,
                       "-c", "SELECT pg_database_size(current_database())", text=True,
                       stdout=subprocess.PIPE).stdout.strip()
        total += int(size)
    require_space(payload, total * 3 + 32 * 1024 * 1024)
    for i, db in enumerate(spec["databases"]):
        path = payload / ("db-" + str(i) + ".dump")
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as stream:
            exec_pg("pg_dump", "-U", spec["user"], "-Fc", "-d", db, stdout=stream)
        with path.open("rb") as stream:
            exec_pg("pg_restore", "--list", stdin=stream, stdout=subprocess.DEVNULL)
    # Globals contain password hashes and must stay inside encrypted payload.
    with os.fdopen(os.open(payload / "globals.sql", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as stream:
        exec_pg("pg_dumpall", "-U", spec["user"], "--globals-only", stdout=stream)
    helper = load_object_helper()
    # Check storage estimate before copying. No size assumptions from db size.
    object_size = sum(int(item["size"]) for item in helper.entries(object_dc, spec["bucket"]))
    require_space(payload, object_size * 3 + 32 * 1024 * 1024)
    # Preserve the exact object-store data, IAM and bucket metadata; a logical
    # copy alone cannot prove restoration of the original runtime credential.
    from storage_proof import object_inventory
    from volume_snapshot import cold_snapshot
    inventory = object_inventory(helper, object_dc, spec["bucket"], payload)
    storage_volume = cold_snapshot(docker, storage, VOLUMES[product]["minio"],
                                   payload / "storage-volume.tar", product=product)
    # Writers remain stopped while measuring the same data captured by pg_dump.
    db = spec["databases"][0]
    query = lambda sql: pg_query(db, sql)
    references(product, query, inventory)
    data_fingerprint = fingerprint(query, lambda sql, stream: pg_query(db, sql, stream), payload)
    from restore import verify_history
    verify_history(product, release["schema"], query)
    write_payload(payload / "configuration.env", config.read_bytes())
    write_payload(payload / "release.json", json.dumps(release, sort_keys=True).encode())
    for db in spec["databases"]:
        check_sessions(db)
    final = inspect()
    if any(final[s]["Id"] != active[s]["Id"] for s in final):
        raise ValueError("Data service changed during snapshot")
    return {
        "revision": release["revision"], "layout": spec,
        "images": {s: row["Image"] for s, row in active.items()},
        "objects": inventory, "schema": release["schema"], "fingerprint": data_fingerprint,
        "storage_volume": storage_volume,
    }
