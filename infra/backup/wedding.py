"""Wedding's four databases, private MinIO volume and both persistent Redis stores."""
import contextlib
import hashlib
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

from adapters import DOMAINS, inspect_services, layout, write_payload
from archive import private_dir, private_file, require_space, open_verified
from invariants import fingerprint
from restore import isolated, verify_history, wait_ready, IMAGE, CID, budget
from volume_snapshot import cold_snapshot, restored_volume, inspect, tar_inventory

APP = Path(__file__).resolve().parents[2] / "apps/wedding"
REDIS_VOLUMES = {"redis-app": "wedding_auth-redis-data", "redis-queue": "wedding_redis-data"}
QUEUE = (("LLEN", "bull:media:active"), ("LLEN", "bull:media:wait"), ("LLEN", "bull:media:paused"),
         ("ZCARD", "bull:media:delayed"), ("ZCARD", "bull:media:prioritized"))
WRITERS = ("frontend", "backend", "core", "worker")

def command(*args, **kwargs):
    return subprocess.run(args, cwd=APP, check=True, timeout=7200, **kwargs)

def docker(*args, **kwargs):
    return command("docker", *args, **kwargs)

def compose(*args, **kwargs):
    return command("docker", "compose", *args, **kwargs)

def read_config(path):
    private_file(path)
    data = {}
    for line in path.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or not re.fullmatch(r"[A-Z_][A-Z0-9_]*", key) or key in data:
            raise ValueError("Invalid Wedding configuration")
        data[key] = value
    return data

def active_release(revision=None):
    cfg = APP / ".env"
    values = read_config(cfg)
    from wedding_revision import histories, git
    revision = revision or git("rev-parse","HEAD")
    model = json.loads(command("bash","-ec",'source infra/deploy/build-images.sh; prepare_build_tags "$1"; docker compose --profile provision config --format json',"backup",revision,text=True,stdout=subprocess.PIPE).stdout)
    if model["name"] != "wedding":
        raise ValueError("Unexpected Wedding project")
    services = model["services"]
    spec = layout("wedding", values)
    schemas = histories(revision)
    ids = docker("ps", "-aq", "--no-trunc", "--filter", "label=com.docker.compose.project=wedding",
                 text=True, stdout=subprocess.PIPE).stdout.splitlines()
    rows = json.loads(docker("inspect", *ids, text=True, stdout=subprocess.PIPE).stdout)
    live = {}
    for row in rows:
        if not row["State"]["Running"]:
            continue
        labels = row["Config"]["Labels"]
        name = labels.get("com.docker.compose.service")
        if labels.get("com.docker.compose.project") != "wedding" or name in live or name not in services:
            raise ValueError("Unexpected Wedding service")
        live[name] = row
    if set(live) != set(WRITERS) | {"postgres", "minio", "redis-app", "redis-queue"}:
        raise ValueError("Wedding release services incomplete")
    for name, row in live.items():
        if row["State"].get("Health", {}).get("Status", "healthy") != "healthy":
            raise ValueError("Unhealthy Wedding release")
        target = docker("image", "inspect", "--format", "{{.Id}}", services[name]["image"],
                        text=True, stdout=subprocess.PIPE).stdout.strip()
        if target != row["Image"]:
            raise ValueError("Checkout source tree does not match active image")
        live_env = dict(x.split("=", 1) for x in row["Config"]["Env"] if "=" in x)
        for k, v in services[name].get("environment", {}).items():
            if live_env.get(k) != str(v):
                raise ValueError("Active Wedding environment differs from resolved configuration")
    pg = live["postgres"]["Id"]
    for i, domain in enumerate(DOMAINS):
        db = spec["databases"][i]
        def query(sql):
            return docker("exec","-i",pg,"psql","-XqAt","-v","ON_ERROR_STOP=1",
                          "-U","wedding_admin","-d",db,"-c",sql,text=True,
                          stdout=subprocess.PIPE).stdout.strip()
        verify_history("order",schemas[domain.lower()],query)
    mc_image = docker("image", "inspect", "--format", "{{.Id}}", services["minio-init"]["image"],
                      text=True, stdout=subprocess.PIPE).stdout.strip()
    return cfg, values, {"revision": revision, "schema": schemas, "images": {k:v["Image"] for k,v in live.items()},
                         "mc_image": mc_image, "revision_kind": "verified-compatible-source-tree"}

def queue_state(docker, cid):
    values = []
    for op, key in QUEUE:
        value = docker("exec", cid, "sh", "-ec",
                       'export REDISCLI_AUTH="$REDIS_PASSWORD"; exec redis-cli --raw -e "$@"',
                       "redis", op, key, text=True, stdout=subprocess.PIPE).stdout.strip()
        values.append(int(value))
    if values[0] != 0:
        raise ValueError("Wedding media queue has in-flight jobs; retry after drain")
    return values

def media_references(query):
    rows = json.loads(query("""SELECT COALESCE(json_agg(x),'[]'::json) FROM
        (SELECT "orderId"::text AS oid,id::text AS aid,kind::text AS kind,
         "processedAt" IS NOT NULL AS processed FROM "MediaAsset"
         WHERE status IN ('ATTACHED','REPLACING')) x"""))
    refs = []
    for row in rows:
        base = "orders/" + row["oid"] + "/" + row["aid"] + "/"
        refs.append(base + "original")
        if row["processed"]:
            refs.extend((base + "photo.webp", base + "og.jpg") if row["kind"] == "PHOTO" else (base + "video.mp4",))
    return sorted(set(refs))

def capture_wedding(product, config, release, settings, payload, docker):
    if product != "wedding":
        raise ValueError("Wrong Wedding adapter")
    spec = layout(product, settings)
    ids = docker("ps", "-aq", "--filter", "label=com.docker.compose.project=wedding",
                 text=True, stdout=subprocess.PIPE).stdout.splitlines()
    active = inspect_services(product, json.loads(docker("inspect", *ids, text=True, stdout=subprocess.PIPE).stdout))
    pg = active["postgres"]["Id"]
    for service in active:
        if active[service]["Image"] != release["images"][service]:
            raise ValueError("Wedding data engine changed after verification")
    def pg_exec(*args, **kwargs):
        return docker("exec", "-i", "-e", "PGTZ=UTC", pg, *args, **kwargs)
    def pg_query(db, sql, stream=None):
        args = ("psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "wedding_admin", "-d", db, "-c", sql)
        if stream is not None:
            pg_exec(*args, stdout=stream)
            return
        return pg_exec(*args, text=True, stdout=subprocess.PIPE).stdout.strip()
    def check_sessions(db):
        if pg_query(db, "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type=\x27client backend\x27 AND usename<>current_user") != "0":
            raise ValueError("Wedding writer sessions remain after quiesce")
    for db in spec["databases"]:
        check_sessions(db)
    total = sum(int(pg_query(db, "SELECT pg_database_size(current_database())")) for db in spec["databases"])
    require_space(payload, total * 3 + 32 * 1024 * 1024)
    fingerprints = {}
    for i, domain in enumerate(DOMAINS):
        db = spec["databases"][i]
        path = payload / ("db-" + str(i) + ".dump")
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as stream:
            pg_exec("pg_dump", "-U", "wedding_admin", "-Fc", "-d", db, stdout=stream)
        with path.open("rb") as stream:
            pg_exec("pg_restore", "--list", stdin=stream, stdout=subprocess.DEVNULL)
        query = lambda sql: pg_query(db, sql)
        verify_history("order", release["schema"][domain.lower()], query)
        fingerprints[domain.lower()] = fingerprint(query, lambda sql, stream: pg_query(db, sql, stream), payload)
    with os.fdopen(os.open(payload / "globals.sql", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as stream:
        pg_exec("pg_dumpall", "-U", "wedding_admin", "--globals-only", stdout=stream)
    refs = media_references(lambda sql: pg_query(spec["databases"][3], sql))
    queue = queue_state(docker, active["redis-queue"]["Id"])
    volumes = {}
    for service, name in (("minio", "wedding_minio-data"), *REDIS_VOLUMES.items()):
        volumes[service] = cold_snapshot(docker, active[service]["Id"], name, payload / (service + ".tar"))
    for db in spec["databases"]:
        check_sessions(db)
    write_payload(payload / "redis-runtime.sh", (APP / "infra/redis/runtime.sh").read_bytes())
    write_payload(payload / "configuration.env", config.read_bytes())
    write_payload(payload / "release.json", json.dumps(release, sort_keys=True).encode())
    return {"revision": release["revision"], "schema": release["schema"], "layout": spec,
            "images": release["images"], "mc_image": release["mc_image"], "fingerprints": fingerprints,
            "media_references": refs, "queue": queue, "volumes": volumes}

def manual_wedding():
    from operation import manual_backup
    cfg, settings, release = active_release()
    def verify():
        _, _, current = active_release()
        if current != release:
            raise ValueError("Wedding release changed")
    return manual_backup("wedding", cfg, release, settings, verify,
                         lambda: compose("stop", "-t", "90", *WRITERS),
                         lambda: compose("up", "-d", "--no-deps", "--no-build", "--no-recreate", "--wait", *WRITERS),
                         docker=docker, capture=capture_wedding)

@contextlib.contextmanager
def mc_sidecar(docker, storage, image, values):
    if not IMAGE.fullmatch(image):
        raise ValueError("Invalid MC image")
    target = inspect(docker, storage)
    if target["HostConfig"]["NetworkMode"] != "none" or not target["Config"]["Labels"].get("io.mumix.restore-volume"):
        raise ValueError("MC requires isolated storage target")
    import secrets
    token = secrets.token_hex(16)
    label = "io.mumix.restore-mc"
    # Storage and sidecar share the budget; sidecar is lightweight but bounded.
    cpu, ram = budget(2)
    from staging import staging_for
    with tempfile.TemporaryDirectory(dir=staging_for("wedding"), prefix="mumix-mc-") as tmp:
        env = Path(tmp) / "env"
        env.write_text("MINIO_ROOT_USER=" + values["MINIO_ROOT_USER"] + "\nMINIO_ROOT_PASSWORD=" + values["MINIO_ROOT_PASSWORD"] + "\n")
        env.chmod(0o600)
        try:
            cid = docker("run", "-d", "--pull=never", "--network", "container:" + storage,
                         "--cpus", cpu, "--memory", ram, "--memory-swap", ram,
                         "--label", label + "=" + token, "--env-file", str(env),
                         "--entrypoint", "/bin/sh", image, "-c", "sleep 86400",
                         text=True, stdout=subprocess.PIPE).stdout.strip()
            if not CID.fullmatch(cid):
                raise ValueError("Invalid MC sidecar")
            def dc(*args, **kwargs):
                if args[:3] != ("exec", "-T", "minio"):
                    raise ValueError("Unexpected MC request")
                return docker("exec", "-i", cid, *args[3:], **kwargs)
            yield dc
        finally:
            ids = docker("ps", "-aq", "--no-trunc", "--filter", "label=" + label + "=" + token,
                         text=True, stdout=subprocess.PIPE).stdout.splitlines()
            for cid in ids:
                row = inspect(docker, cid)
                if row["Config"]["Labels"].get(label) != token or row["Config"]["Labels"].get("com.docker.compose.project"):
                    raise ValueError("Unsafe MC cleanup")
                docker("rm", "-f", "-v", cid, stdout=subprocess.DEVNULL)

def restore_wedding(archive, key, workspace, docker, rehearsal=None):
    from adapters import load_object_helper
    import secrets
    with open_verified(archive, key, workspace, "wedding") as (payload, manifest):
        meta = manifest["metadata"]
        values = read_config(payload / "configuration.env")
        spec = layout("wedding", values)
        if spec != meta["layout"]:
            raise ValueError("Wedding restore configuration differs")
        release = json.loads((payload / "release.json").read_text())
        if release["revision"] != meta["revision"] or release["schema"] != meta["schema"] or release["images"] != meta["images"]:
            raise ValueError("Wedding restore release metadata differs")
        required = {"db-" + str(i) + ".dump" for i in range(4)} | {"globals.sql", "configuration.env", "release.json",
                    "minio.tar", "redis-app.tar", "redis-queue.tar", "redis-runtime.sh"}
        if set(manifest["files"]) != required:
            raise ValueError("Incomplete Wedding snapshot")
        bootstrap = "restore_" + secrets.token_hex(12)
        pg_env = {"POSTGRES_USER": bootstrap, "POSTGRES_PASSWORD": secrets.token_hex(32), "POSTGRES_DB": "postgres"}
        with isolated(docker, "wedding", "pg", meta["images"]["postgres"], pg_env, concurrent=2 if rehearsal else 1) as pg:
            def pg_exec(*args, **kwargs):
                return docker("exec", "-i", "-e", "PGTZ=UTC", pg, "sh", "-ec",
                              'export PGPASSWORD="$POSTGRES_PASSWORD"; exec "$@"', "restore", *args, **kwargs)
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
            for i, domain in enumerate(DOMAINS):
                with (payload / ("db-" + str(i) + ".dump")).open("rb") as stream:
                    pg_exec("pg_restore", "-h", "127.0.0.1", "-U", bootstrap, "-d", "postgres",
                            "--create", "--exit-on-error", stdin=stream, stdout=subprocess.DEVNULL)
                db = spec["databases"][i]
                def query(sql):
                    return pg_exec("psql", "-XqAt", "-h", "127.0.0.1", "-U", bootstrap, "-d", db,
                                   "-v", "ON_ERROR_STOP=1", "-c", sql, text=True, stdout=subprocess.PIPE).stdout.strip()
                def stream_query(sql, stream):
                    pg_exec("psql", "-XqAt", "-h", "127.0.0.1", "-U", bootstrap, "-d", db,
                            "-v", "ON_ERROR_STOP=1", "-c", sql, stdout=stream)
                verify_history("order", meta["schema"][domain.lower()], query)
                if fingerprint(query, stream_query, payload) != meta["fingerprints"][domain.lower()]:
                    raise ValueError("Wedding restored database differs")
                if domain == "MEDIA" and media_references(query) != meta["media_references"]:
                    raise ValueError("Wedding media references differ")
            if rehearsal is not None:
                rehearsal(pg, pg_exec, bootstrap, spec, values, meta)
        # Data engines restored sequentially, PostgreSQL no longer running.
        minio_env = {k: values[k] for k in ("MINIO_ROOT_USER", "MINIO_ROOT_PASSWORD")}
        with restored_volume(docker, "minio", meta["images"]["minio"], minio_env, payload / "minio.tar",
                             meta["volumes"]["minio"], ("server", "/data"), concurrent=2) as storage:
            with mc_sidecar(docker, storage, meta["mc_image"], values) as dc:
                helper = load_object_helper()
                def ready():
                    try:
                        list(helper.entries(dc, spec["bucket"]))
                        return True
                    except subprocess.CalledProcessError:
                        return False
                wait_ready(ready)
                inventory = {item["key"] for item in helper.entries(dc, spec["bucket"])}
                if not set(meta["media_references"]) <= inventory:
                    raise ValueError("Wedding media objects missing")
                # Read every restored object through the real S3 service.
                with tempfile.TemporaryFile(dir=payload) as sink:
                    for name in sorted(inventory):
                        sink.seek(0)
                        sink.truncate()
                        helper.mc(dc, "cat", "snapshot/" + spec["bucket"] + "/" + name, stdout=sink)
        for service, mode, env in (
            ("redis-app", "app", {k:values[k] for k in ("AUTH_REDIS_PASSWORD", "INVITATION_REDIS_PASSWORD")}),
            ("redis-queue", "persistent", {"REDIS_PASSWORD": values["MEDIA_REDIS_PASSWORD"]}),
        ):
            with restored_volume(docker, service, meta["images"][service], env, payload / (service + ".tar"),
                                 meta["volumes"][service], ("sh", "/tmp/wedding-redis.sh", mode),
                                 script=payload / "redis-runtime.sh") as cid:
                def ready():
                    try:
                        docker("exec", cid, "sh", "/tmp/wedding-redis.sh",
                               "app-health" if mode == "app" else "health",
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        return True
                    except subprocess.CalledProcessError:
                        return False
                wait_ready(ready)
                if service == "redis-queue" and queue_state(docker, cid) != meta["queue"]:
                    raise ValueError("Wedding durable queue differs")
        return {"product": "wedding", "revision": meta["revision"], "archive": archive.name, "result": "restore-verified"}

if __name__ == "__main__":
    manual_wedding()
