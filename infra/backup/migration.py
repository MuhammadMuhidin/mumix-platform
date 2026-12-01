"""Experimental pre-migration backup and real isolated operator-image rehearsal.

No production SQL is executed here. The native deployment owns the product lock
and pending state; never resume an old frontend after actual migration begins.
"""
import json
import os
import re
import secrets
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import quote

from adapters import capture_standard
from archive import digest, open_verified, private_dir, publish
from gate import plan, protect
from catalog import register, cleanup, stamp
from invariants import references
from jobs import serial_lock
from monitoring import event, record, notify
from operation import root_paths, docker_runner, experimental
from restore import IMAGE, CID, budget, restore_standard, verify_history
from staging import staging_for
from restore_daemon import select_restore_docker
from restore_images import required_images, prepared_images
from capacity import pre_snapshot, pre_restore

def normalize(product, schema):
    if product == "booking":
        if not isinstance(schema, dict):
            raise ValueError("Invalid Booking history")
        return schema
    if product == "order":
        pairs = [tuple(x.split(":", 1)) for x in schema]
    elif product == "cash":
        pairs = [(x.split("  ", 1)[1].split("/")[2], x.split("  ", 1)[0]) for x in schema]
    else:
        raise ValueError("No standard migration adapter")
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate migration history")
    return result

def native_schema(product, mapping):
    if product == "booking":
        return mapping
    if product == "order":
        return [name + ":" + sha for name, sha in sorted(mapping.items())]
    if product == "cash":
        return [sha + "  prisma/migrations/" + name + "/migration.sql" for name, sha in sorted(mapping.items())]
    raise ValueError("No standard migration adapter")

def migration_files(product, app):
    if product == "booking":
        return {p.name: p for p in sorted((app / "db/migrations").glob("*.sql"))}
    return {p.parent.name: p for p in sorted((app / "prisma/migrations").glob("*/migration.sql"))}

def isolated_operator(docker, product, pg, image, values):
    if not CID.fullmatch(pg) or not IMAGE.fullmatch(image):
        raise ValueError("Invalid rehearsal identity")
    rows = json.loads(docker("inspect", pg, text=True, stdout=subprocess.PIPE).stdout)
    if len(rows) != 1:
        raise ValueError("Unexpected rehearsal DB")
    db = rows[0]
    labels = db["Config"]["Labels"]
    if (labels.get("io.mumix.restore-product") != product or
            not labels.get("io.mumix.restore-job") or
            labels.get("com.docker.compose.project") or
            db["HostConfig"]["NetworkMode"] != "none" or
            db["HostConfig"].get("PortBindings")):
        raise ValueError("Refuse migration against non-isolated database")
    cpu, ram = budget(2)
    token = secrets.token_hex(16)
    label = "io.mumix.rehearsal-job"
    with tempfile.TemporaryDirectory(dir=staging_for(product), prefix="mumix-rehearsal-") as tmp:
        config = Path(tmp) / "env"
        config.write_text("".join(k + "=" + v + "\n" for k, v in values.items()))
        config.chmod(0o600)
        try:
            cid = docker("create", "--pull=never", "--network", "container:" + pg,
                         "--cpus", cpu, "--memory", ram, "--memory-swap", ram,
                         "--label", label + "=" + token, "--env-file", str(config),
                         image, text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout.strip()
            if not CID.fullmatch(cid):
                raise ValueError("Invalid rehearsal container ID")
            docker("start", "-a", cid, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            state = json.loads(docker("inspect", cid, text=True, stdout=subprocess.PIPE).stdout)[0]["State"]
            if state["Running"] or state["ExitCode"] != 0:
                raise ValueError("Isolated migration failed")
        finally:
            ids = docker("ps", "-aq", "--no-trunc", "--filter", "label=" + label + "=" + token,
                         text=True, stdout=subprocess.PIPE).stdout.splitlines()
            for cid in ids:
                if not CID.fullmatch(cid):
                    raise ValueError("Invalid rehearsal cleanup ID")
                row = json.loads(docker("inspect", cid, text=True, stdout=subprocess.PIPE).stdout)[0]
                if row["Config"]["Labels"].get(label) != token or row["Config"]["Labels"].get("com.docker.compose.project"):
                    raise ValueError("Unsafe rehearsal cleanup")
                docker("rm", "-f", "-v", cid, stdout=subprocess.DEVNULL)

def isolated_migrate(docker, product, pg, image, env):
    role = product + "_migrator"
    url = "postgresql://" + role + ":" + quote(env["MIGRATOR_PASSWORD"], safe="") + "@127.0.0.1:5432/" + product
    values = {"MIGRATION_DATABASE_URL": url}
    if product == "booking":
        values["DATABASE_URL"] = "postgresql://booking_runtime:" + quote(env["RUNTIME_PASSWORD"], safe="") + "@127.0.0.1:5432/booking"
    return isolated_operator(docker, product, pg, image, values)

def prepare_migration(product, app, config, active, settings, revision, operator_image,
                      verify, stop, resume, docker=docker_runner, target_engines=None):
    """Leave writers stopped only on success. Caller must then enter native rollout.

    Call after building target operator image, before changing data services or
    writing pending. Requires an exact healthy release. Unknown migrations run
    rehearsal; destructive changes remain blocked. No engine upgrades here.
    """
    experimental()
    applied = normalize(product, active["schema"])
    files = migration_files(product, app)
    policy = app / "infra/migration-risk.json"
    reviewed = json.loads(policy.read_text()) if policy.is_file() else {}
    p = plan(product, revision, applied, files, reviewed)
    if not p.needs_backup:
        return None
    if not isinstance(target_engines, dict) or set(target_engines) != {"postgres", "minio"}:
        raise ValueError("Target engine identities required for migration protection")
    root, key, destination, status = root_paths(product)
    workspace = staging_for(product)
    with serial_lock(root / "serial.lock"):
        restore_docker = select_restore_docker(docker) if p.needs_rehearsal else None
        verify()
        if p.needs_rehearsal:
            # Stage exact target images before any writer is stopped. The later
            # authenticated manifest must still match these engine identities.
            required=required_images(product,{"images":target_engines},(operator_image,))
            with prepared_images(docker,restore_docker,required,workspace):
                pass
        pre_snapshot(product,workspace,destination,docker)
        stopped = False
        try:
            with tempfile.TemporaryDirectory(dir=workspace, prefix=".migration-") as tmp:
                payload = private_dir(Path(tmp) / "payload")
                def backup():
                    nonlocal stopped
                    stopped = True
                    stop()
                    snapshot_at = stamp()
                    meta = capture_standard(product, config, active, settings, payload, docker)
                    if any(meta["images"][service] != target_engines[service] for service in target_engines):
                        raise ValueError("Engine upgrade requires separate reviewed restore rehearsal")
                    meta["kind"] = "pre-migration"
                    meta["created_at"] = snapshot_at
                    meta["target_revision"] = revision
                    archive = publish(product, payload, meta, key, destination, workspace=workspace)
                    register(product, key, destination, archive, workspace=workspace)
                    return archive
                def validate(archive):
                    with open_verified(archive, key, workspace, product) as (_, manifest):
                        meta = manifest["metadata"]
                        if meta.get("kind") != "pre-migration" or meta.get("target_revision") != revision:
                            raise ValueError("Archive target mismatch")
                        return {"product": product, "revision": meta["revision"],
                                "schema": normalize(product, meta["schema"]), "archive_sha256": digest(archive)}
                def rehearsal(archive, planned):
                    desired = dict(planned.desired)
                    def run(pg, query, env, meta, objects):
                        isolated_migrate(restore_docker, product, pg, operator_image, env)
                        verify_history(product, native_schema(product, desired), query)
                        references(product, query, objects)
                    pre_restore(archive,workspace,restore_docker)
                    with open_verified(archive,key,workspace,product) as (_, manifest):
                        images=required_images(product,manifest["metadata"],(operator_image,))
                    with prepared_images(docker,restore_docker,images,workspace):
                        pre_restore(archive,workspace,restore_docker)
                        restore_standard(product, archive, key, workspace, restore_docker, rehearsal=run)
                    return {"product": product, "revision": revision, "schema": desired,
                            "archive_sha256": digest(archive), "result": "rehearsal-verified"}
                archive = protect(p, active["revision"], backup, validate, rehearsal)
                # Unknown changes are rehearsed but still require reviewed risk metadata
                # before deployment; SQL can be destructive even if rehearsal succeeds.
                missing = set(dict(p.desired)) - set(dict(p.prior)) - set(reviewed)
                if missing:
                    raise ValueError("Pending migration requires digest-bound risk review")
                cleanup(product, key, destination, archive.name)
                notify(root, event(product, "backup", "ok"))
                print("Pre-migration protection verified:", archive.name)
                return archive
        except (Exception, SystemExit):
            if stopped:
                resume()
                verify()
            notify(root, event(product, "backup", "failed"))
            raise

def target_images(model, docker=docker_runner):
    result={}
    for service in ("postgres","minio"):
        image=model["services"][service]["image"]
        ident=docker("image","inspect","--format","{{.Id}}",image,text=True,stdout=subprocess.PIPE).stdout.strip()
        if not IMAGE.fullmatch(ident):
            raise ValueError("Target engine not available locally")
        result[service]=ident
    return result
