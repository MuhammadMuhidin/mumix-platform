"""Consistent local DB/object backup for Order and Booking.

Called only by their native operator while it holds the exclusive lock.
Writers are quiesced during capture. No restore or deletion is performed.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tarfile
import tempfile
import time
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[2]
# Reuse Cash's established object archive format; no duplicate storage implementation.
spec = importlib.util.spec_from_file_location("object_backup", ROOT / "apps/cash/infra/object_backup.py")
objects = importlib.util.module_from_spec(spec)
spec.loader.exec_module(objects)
verify_spec = importlib.util.spec_from_file_location("archive_verify", Path(__file__).with_name("archive-verify.py"))
archive_verify = importlib.util.module_from_spec(verify_spec)
verify_spec.loader.exec_module(archive_verify)
BUCKETS = {"order": "order-menu", "booking": "booking-private"}


def run(args, **kw):
    return subprocess.run(args, check=True, stderr=subprocess.DEVNULL, **kw)


def output(*args):
    return run(args, stdout=subprocess.PIPE, text=True, timeout=30).stdout.strip()


def identity(product, service):
    row = output("docker", "container", "inspect", "--format",
                 '{{.Id}} {{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}} {{.State.Status}}',
                 product + "-" + service).split()
    if len(row) != 4 or row[1:] != [product, service, "running"] or not re.fullmatch("[a-f0-9]{64}", row[0]):
        raise ValueError("container identity or state mismatch")
    return row[0]


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def private_dir(path):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("unsafe backup directory")


def syncdir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def publish(work, destination, product, release):
    manifest = {"format": 1, "product": product, "revision": release["revision"],
                "schema": release["schema"], "bucket": BUCKETS[product],
                "database": digest(work / "database.dump"), "objects": digest(work / "objects.tar")}
    (work / "manifest.json").write_text(json.dumps(manifest, sort_keys=True))
    archive = work / "backup.tar"
    with tarfile.open(archive, "w") as stream:
        for name in ("database.dump", "objects.tar", "manifest.json"):
            stream.add(work / name, arcname=name, recursive=False)
    archive.chmod(0o600)
    with archive.open("rb") as stream:
        os.fsync(stream.fileno())
    # Read back the complete archive payload before publishing.
    with tarfile.open(archive, "r:") as stream:
        if stream.getnames() != ["database.dump", "objects.tar", "manifest.json"]:
            raise ValueError("invalid archive contents")
        for name, key in (("database.dump", "database"), ("objects.tar", "objects")):
            with stream.extractfile(name) as payload:
                if hashlib.file_digest(payload, "sha256").hexdigest() != manifest[key]:
                    raise ValueError("archive payload mismatch")
        if json.load(stream.extractfile("manifest.json")) != manifest:
            raise ValueError("archive manifest mismatch")
    archive_verify.verify_archive(archive, product)
    checksum = digest(archive)
    name = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ-") + checksum + ".tar"
    os.link(archive, destination / name)
    syncdir(destination)
    return name


def backup(product, release, state):
    if product not in BUCKETS:
        raise ValueError("unsupported product")
    private_dir(state)
    destination = state / "backups"
    destination.mkdir(mode=0o700, exist_ok=True)
    private_dir(destination)
    frontend, postgres, minio = (identity(product, s) for s in ("frontend", "postgres", "minio"))
    expected_image = release["image"].split()[0]
    if output("docker", "inspect", "--format", "{{.Image}}", frontend) != expected_image:
        raise ValueError("active frontend image mismatch")
    # Confirm required tools before downtime. MinIO credentials stay inside the container.
    run(["docker", "exec", minio, "mc", "--version"], stdout=subprocess.DEVNULL, timeout=30)
    run(["docker", "exec", postgres, "pg_dump", "--version"], stdout=subprocess.DEVNULL, timeout=30)
    old_umask = os.umask(0o077)
    try:
        with tempfile.TemporaryDirectory(dir=destination, prefix=".partial-") as scratch:
            work = Path(scratch)
            try:
                run(["docker", "stop", "-t", "45", frontend], stdout=subprocess.DEVNULL, timeout=75)
                if output("docker", "inspect", "--format", "{{.State.Running}}", frontend) != "false":
                    raise ValueError("writer did not stop")
                with (work / "database.dump").open("xb") as stream:
                    run(["docker", "exec", postgres, "pg_dump", "--no-password", "-U", "postgres",
                         "-d", product, "-Fc"], stdout=stream)
                if not (work / "database.dump").stat().st_size:
                    raise ValueError("empty database archive")
                with (work / "database.dump").open("rb") as stream:
                    run(["docker", "exec", "-i", postgres, "pg_restore", "--exit-on-error", "--file=/dev/null"],
                        stdin=stream)
                def dc(*args, **kw):
                    if args[:3] != ("exec", "-T", "minio"):
                        raise ValueError("unexpected object archive command")
                    cmd = ["docker", "exec"]
                    if "stdin" in kw:
                        cmd.append("-i")
                    return run([*cmd, minio, *args[3:]], **kw)
                objects.dump(dc, BUCKETS[product], work / "objects.tar")
                if output("docker", "inspect", "--format", "{{.State.Running}}", frontend) != "false":
                    raise ValueError("writer restarted during backup")
            finally:
                # Restart only the exact original container, never build or recreate.
                if output("docker", "inspect", "--format", "{{.State.Running}}", frontend) != "true":
                    run(["docker", "start", frontend], stdout=subprocess.DEVNULL, timeout=75)
                deadline = time.monotonic() + 240
                while output("docker", "inspect", "--format", "{{.State.Health.Status}}", frontend) != "healthy":
                    if time.monotonic() >= deadline:
                        raise ValueError("frontend did not become healthy")
                    time.sleep(2)
            # The staged payload is immutable to the application. Resume traffic
            # before archive assembly and checksum verification.
            return publish(work, destination, product, release)
    finally:
        os.umask(old_umask)


def mark_verified(state, name):
    """Called only after the native operator confirms application readiness."""
    private_dir(state)
    if not re.fullmatch(r"[0-9]{8}T[0-9]{6}[0-9]{6}Z-[a-f0-9]{64}\.tar", name):
        raise ValueError("invalid backup name")
    archive = state / "backups" / name
    info = archive.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("unsafe published archive")
    with tempfile.NamedTemporaryFile(mode="w", dir=state, delete=False) as stream:
        marker = Path(stream.name)
        json.dump({"archive": name, "mode": "local"}, stream)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(marker, state / "last-backup.json")
    syncdir(state)
