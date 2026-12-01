"""Restore primitives for an authenticated standard-product snapshot.

No production cutover. Temporary containers use no network, no published ports,
no production mounts and verified IDs. Callers must hold the archive pin/lock.
"""
import contextlib
import json
import os
import re
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

from adapters import layout, load_object_helper
from archive import open_verified
from invariants import fingerprint, references

IMAGE = re.compile(r"sha256:[0-9a-f]{64}")
CID = re.compile(r"[0-9a-f]{64}")


def budget(concurrent=1):
    if type(concurrent) is not int or concurrent < 1:
        raise ValueError("Invalid restore concurrency")
    cpus = (len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count() or 1) * .25 / concurrent
    ram = int(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") * .10 / concurrent)
    # Refuse unsupported low-memory restore instead of silently exceeding policy.
    if ram < 256 * 1024 * 1024:
        raise ValueError("Insufficient memory for isolated restore")
    return str(cpus), str(ram)


@contextlib.contextmanager
def isolated(docker, product, service, image, env, command=(), concurrent=1):
    if not IMAGE.fullmatch(image):
        raise ValueError("Restore requires exact local image ID")
    cpu, memory = budget(concurrent)
    token = secrets.token_hex(16)
    label = "io.mumix.restore-job"
    from staging import staging_for
    with tempfile.TemporaryDirectory(dir=staging_for(product), prefix="mumix-restore-env-") as tmp:
        config = Path(tmp) / "env"
        config.write_text("".join(k + "=" + v + "\n" for k, v in env.items()))
        config.chmod(0o600)
        cidfile = Path(tmp) / "cid"
        try:
            docker("run", "-d", "--pull=never", "--network", "none", "--restart", "no",
                   "--cpus", cpu, "--memory", memory, "--memory-swap", memory,
                   "--label", label + "=" + token,
                   "--label", "io.mumix.restore-product=" + product,
                   "--name", "mumix-restore-" + product + "-" + service + "-" + token,
                   "--cidfile", str(cidfile), "--env-file", str(config), image, *command,
                   stdout=subprocess.DEVNULL)
            cid = cidfile.read_text().strip()
            if not CID.fullmatch(cid):
                raise ValueError("Invalid restore container ID")
            yield cid
        finally:
            # Docker may have created a container before reporting a failed start.
            # Search only by the cryptographically random job label; never remove by name.
            ids = docker("ps", "-aq", "--no-trunc", "--filter", "label=" + label + "=" + token,
                         text=True, stdout=subprocess.PIPE).stdout.splitlines()
            for cid in ids:
                if not CID.fullmatch(cid):
                    raise ValueError("Invalid cleanup container ID")
                rows = json.loads(docker("inspect", cid, text=True, stdout=subprocess.PIPE).stdout)
                if len(rows) != 1 or rows[0]["Config"]["Labels"].get(label) != token:
                    raise ValueError("Restore cleanup identity mismatch")
                if rows[0]["Config"]["Labels"].get("com.docker.compose.project"):
                    raise ValueError("Refuse cleanup of Compose resource")
                docker("rm", "-f", "-v", cid, stdout=subprocess.DEVNULL)


def wait_ready(check, seconds=120):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return
        time.sleep(2)
    raise TimeoutError("Isolated restore service not ready")


def schema_sql(product):
    if product == "booking":
        return "SELECT COALESCE(json_object_agg(name,sha),'{}'::json) FROM public.schema_migrations"
    if product == "cash":
        return ("SELECT checksum||'  prisma/migrations/'||migration_name||'/migration.sql' "
                "FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name")
    return ("SELECT migration_name||':'||checksum FROM public._prisma_migrations "
            "WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY 1")


def verify_history(product, expected, execute):
    if product != "booking":
        failures = execute("SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL")
        if failures != "0":
            raise ValueError("Restored failed migration")
    actual = execute(schema_sql(product))
    actual = json.loads(actual) if product == "booking" else actual.splitlines()
    if actual != expected:
        raise ValueError("Restored migration history differs")


def restore_standard(product, archive, key, workspace, docker, invariant_check=None, rehearsal=None):
    """Restore authenticated DB and objects and run product-specific invariant callback.

    This restores only into disposable containers. The optional rehearsal uses
    the already verified isolated PostgreSQL after MinIO has been checked.
    Wedding is intentionally unsupported until durable Redis and object sidecar are ready.
    """
    if product not in {"cash", "order", "booking"}:
        raise ValueError("No supported restore adapter")
    with open_verified(archive, key, workspace, product) as (payload, manifest):
        meta = manifest["metadata"]
        spec = meta["layout"]
        env = {}
        for line in (payload / "configuration.env").read_text().splitlines():
            if line and not line.startswith("#"):
                k, sep, v = line.partition("=")
                if not sep or k in env:
                    raise ValueError("Invalid restored configuration")
                env[k] = v
        if spec != layout(product, env):
            raise ValueError("Restored configuration does not match manifest")
        release = json.loads((payload / "release.json").read_text())
        if release["revision"] != meta["revision"] or release["schema"] != meta["schema"]:
            raise ValueError("Restored release metadata differs")
        if set(manifest["files"]) != {"db-0.dump", "globals.sql", "storage-volume.tar", "configuration.env", "release.json"}:
            raise ValueError("Incomplete restore payload")
        bootstrap = "restore_" + secrets.token_hex(12)
        password = secrets.token_hex(32)
        images = meta["images"]
        pg_env = {"POSTGRES_USER": bootstrap, "POSTGRES_PASSWORD": password, "POSTGRES_DB": "postgres"}
        with isolated(docker, product, "pg", images["postgres"], pg_env, concurrent=2) as pg:
            def pg_exec(*args, **kwargs):
                return docker("exec", "-i", "-e", "PGTZ=UTC", pg, "sh", "-ec",
                              'export PGPASSWORD="$POSTGRES_PASSWORD"; exec "$@"',
                              "restore", *args, **kwargs)

            def ready():
                try:
                    pg_exec("psql", "-h", "127.0.0.1", "-U", bootstrap, "-d", "postgres", "-c", "SELECT 1",
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    return True
                except subprocess.CalledProcessError:
                    return False
            wait_ready(ready)
            with (payload / "globals.sql").open("rb") as stream:
                pg_exec("psql", "-X", "-h", "127.0.0.1", "-U", bootstrap, "-d", "postgres",
                        "-v", "ON_ERROR_STOP=1", stdin=stream, stdout=subprocess.DEVNULL)
            with (payload / "db-0.dump").open("rb") as stream:
                pg_exec("pg_restore", "-h", "127.0.0.1", "-U", bootstrap, "-d", "postgres",
                        "--create", "--exit-on-error", stdin=stream, stdout=subprocess.DEVNULL)
            def query(sql):
                return pg_exec("psql", "-XAt", "-h", "127.0.0.1", "-U", bootstrap, "-d", product,
                               "-v", "ON_ERROR_STOP=1", "-c", sql, text=True,
                               stdout=subprocess.PIPE).stdout.strip()
            def stream_query(sql, stream):
                pg_exec("psql", "-XqAt", "-h", "127.0.0.1", "-U", bootstrap, "-d", product,
                        "-v", "ON_ERROR_STOP=1", "-c", sql, stdout=stream)
            verify_history(product, meta["schema"], query)
            if fingerprint(query, stream_query, payload) != meta["fingerprint"]:
                raise ValueError("Restored database fingerprint differs")
            # Verify the original database credentials over TCP, not bootstrap trust.
            from role_proof import verify_runtime_roles
            verify_runtime_roles(docker, product, pg, env)
            from volume_snapshot import restored_volume, inspect
            from storage_proof import object_inventory, verify_runtime
            storage_env = {"MINIO_ROOT_USER": "booking-root" if product == "booking" else env["MINIO_ROOT_USER"],
                           "MINIO_ROOT_PASSWORD": env["MINIO_ROOT_PASSWORD"]}
            with restored_volume(docker, "minio", images["minio"], storage_env,
                                 payload / "storage-volume.tar", meta["storage_volume"],
                                 ("server", "/data"), concurrent=2, product=product) as storage:
                def object_dc(*args, **kwargs):
                    if args[:3] != ("exec", "-T", "minio"):
                        raise ValueError("Unexpected restore object command")
                    return docker("exec", "-i", storage, *args[3:], **kwargs)
                helper = load_object_helper()
                def storage_ready():
                    try:
                        helper.mc(object_dc, "ready", "snapshot", stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        return True
                    except subprocess.CalledProcessError:
                        return False
                wait_ready(storage_ready)
                actual = object_inventory(helper, object_dc, spec["bucket"], payload)
                if actual != meta["objects"]:
                    raise ValueError("Restored object inventory differs")
                references(product, query, actual)
                verify_runtime(docker, product, storage, spec["bucket"], env, inspect)
                if invariant_check is not None:
                    invariant_check(query, actual, meta)
            if rehearsal is not None:
                rehearsal(pg, query, env, meta, actual)
        return {"product": product, "revision": meta["revision"], "archive": archive.name,
                "result": "restore-verified"}
