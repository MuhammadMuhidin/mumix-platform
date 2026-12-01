"""Cold volume archive support for Wedding persistent MinIO/Redis state.

All snapshot/restore targets must be identified by the caller under the native
lock. Docker integration acceptance is required before production use.
"""
import contextlib
import hashlib
import json
import os
import re
import secrets
import subprocess
import tarfile
import tempfile
from pathlib import Path, PurePosixPath

from archive import private_file, require_space
from restore import IMAGE, CID, budget, wait_ready

def tar_inventory(path):
    """Reject traversal, links and special members before handing tar to Docker."""
    inventory = {}
    with tarfile.open(path, "r:") as tar:
        for item in tar:
            name = PurePosixPath(item.name)
            if name.is_absolute() or ".." in name.parts or not (item.isfile() or item.isdir()):
                raise ValueError("Unsafe volume archive member")
            key = str(name)
            if key in inventory:
                raise ValueError("Duplicate volume archive member")
            if key == "." and not item.isdir():
                raise ValueError("Invalid archive root")
            if item.isdir():
                inventory[key] = {"type": "dir"}
            else:
                with tar.extractfile(item) as source:
                    checksum = hashlib.file_digest(source, "sha256").hexdigest()
                inventory[key] = {"type": "file", "size": item.size, "sha256": checksum}
    if not inventory:
        raise ValueError("Empty volume archive")
    return inventory

def inspect(docker, cid):
    if not CID.fullmatch(cid):
        raise ValueError("Invalid container ID")
    rows = json.loads(docker("inspect", cid, text=True, stdout=subprocess.PIPE).stdout)
    if len(rows) != 1 or rows[0]["Id"] != cid:
        raise ValueError("Container identity mismatch")
    return rows[0]

def export_volume(docker, cid, output):
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as stream:
        docker("cp", cid + ":/data/.", "-", stdout=stream)
    private_file(output)
    return tar_inventory(output)

def healthy(docker, cid):
    state = inspect(docker, cid)["State"]
    return state["Running"] and state.get("Health", {}).get("Status", "healthy") == "healthy"

def cold_snapshot(docker, cid, volume_name, output, product="wedding"):
    row = inspect(docker, cid)
    labels = row["Config"]["Labels"]
    if labels.get("com.docker.compose.project") != product:
        raise ValueError("Wrong product volume source")
    data = [m for m in row["Mounts"] if m["Destination"] == "/data"]
    if len(data) != 1 or data[0]["Type"] != "volume" or data[0]["Name"] != volume_name:
        raise ValueError("Unexpected persistent volume")
    volume = json.loads(docker("volume", "inspect", volume_name, text=True, stdout=subprocess.PIPE).stdout)
    if len(volume) != 1 or (volume[0].get("Labels") or {}).get("com.docker.compose.project") != product:
        raise ValueError("Wrong product volume label")
    # Estimate before stopping; fail closed on unavailable size.
    size = docker("exec", cid, "du", "-sk", "/data", text=True, stdout=subprocess.PIPE).stdout.split()
    require_space(output.parent, int(size[0]) * 1024 * 2 + 32 * 1024 * 1024)
    try:
        docker("stop", "-t", "90", cid, stdout=subprocess.DEVNULL)
        state = inspect(docker, cid)["State"]
        if state["Running"] or state["ExitCode"] not in (0, 143):
            raise ValueError("Data service did not stop cleanly")
        # Redis must exit cleanly after flushing AOF, not via SIGTERM fallback.
        if labels.get("com.docker.compose.service", "").startswith("redis-") and state["ExitCode"] != 0:
            raise ValueError("Redis shutdown did not confirm clean exit")
        return export_volume(docker, cid, output)
    finally:
        if not inspect(docker, cid)["State"]["Running"]:
            docker("start", cid, stdout=subprocess.DEVNULL)
        wait_ready(lambda: healthy(docker, cid), seconds=180)

@contextlib.contextmanager
def restored_volume(docker, service, image, env, volume_archive, expected, command, script=None, concurrent=1, product="wedding"):
    """Create stopped disposable target, copy verified contents, re-export, then start."""
    if not IMAGE.fullmatch(image):
        raise ValueError("Invalid restore image")
    if tar_inventory(volume_archive) != expected:
        raise ValueError("Volume archive inventory mismatch")
    cpu, ram = budget(concurrent)
    token = secrets.token_hex(16)
    label = "io.mumix.restore-volume"
    with tempfile.TemporaryDirectory(dir=volume_archive.parent, prefix="mumix-volume-env-") as tmp:
        config = Path(tmp) / "env"
        if any(not re.fullmatch(r"[A-Z_][A-Z0-9_]*", k) or "\n" in v or "\r" in v for k, v in env.items()):
            raise ValueError("Invalid restored environment")
        config.write_text("".join(k + "=" + v + "\n" for k, v in env.items()))
        config.chmod(0o600)
        try:
            # Explicit anonymous volume even for images without a VOLUME instruction.
            cid = docker("create", "--pull=never", "--network", "none", "--restart", "no",
                         "--cpus", cpu, "--memory", ram, "--memory-swap", ram,
                         "--label", label + "=" + token, "--label", "io.mumix.restore-product=" + product,
                         "--volume", "/data", "--env-file", str(config), image, *command,
                         text=True, stdout=subprocess.PIPE).stdout.strip()
            row = inspect(docker, cid)
            if row["Config"]["Labels"].get(label) != token or row["HostConfig"]["NetworkMode"] != "none":
                raise ValueError("Unsafe restored volume target")
            if row["HostConfig"].get("PortBindings") or row["Config"]["Labels"].get("com.docker.compose.project"):
                raise ValueError("Restore target is exposed")
            mounts = [m for m in row["Mounts"] if m["Destination"] == "/data"]
            if len(mounts) != 1 or mounts[0]["Type"] != "volume" or not re.fullmatch(r"[0-9a-f]{64}", mounts[0]["Name"]):
                raise ValueError("Restore target is not anonymous isolated storage")
            with volume_archive.open("rb") as stream:
                docker("cp", "-a", "-", cid + ":/data", stdin=stream)
            with tempfile.TemporaryDirectory(dir=volume_archive.parent, prefix=".volume-readback-") as check:
                actual = export_volume(docker, cid, Path(check) / "readback.tar")
                # Docker may materialize an explicit root directory on readback.
                if {k:v for k,v in actual.items() if k != "."} != {k:v for k,v in expected.items() if k != "."}:
                    raise ValueError("Restored volume content differs")
            if script is not None:
                private_file(script)
                docker("cp", str(script), cid + ":/tmp/wedding-redis.sh")
                # docker cp preserves host file mode; read as root in Redis entrypoint.
            docker("start", cid, stdout=subprocess.DEVNULL)
            yield cid
        finally:
            ids = docker("ps", "-aq", "--no-trunc", "--filter", "label=" + label + "=" + token,
                         text=True, stdout=subprocess.PIPE).stdout.splitlines()
            for cid in ids:
                row = inspect(docker, cid)
                if row["Config"]["Labels"].get(label) != token or row["Config"]["Labels"].get("com.docker.compose.project"):
                    raise ValueError("Unsafe temporary volume cleanup")
                docker("rm", "-f", "-v", cid, stdout=subprocess.DEVNULL)
