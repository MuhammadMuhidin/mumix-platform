"""Validate original product credentials and object content on isolated MinIO only."""
import re
import secrets
import subprocess
import tempfile
import hashlib

def credentials(product, env):
    if product == "booking":
        return "booking-app", env["STORAGE_PASSWORD"]
    if product in ("cash", "order"):
        return env["STORAGE_ACCESS_KEY"], env["STORAGE_SECRET_KEY"]
    if product == "wedding":
        return env["MINIO_APP_USER"], env["MINIO_APP_PASSWORD"]
    raise ValueError("Unknown product")

def probe_path(product, token):
    if not re.fullmatch(r"[0-9a-f]{32}", token):
        raise ValueError("Invalid probe token")
    if product == "booking":
        return token + "/" + token + ".webp"
    if product == "cash":
        return token + "/receipts/" + token
    if product == "order":
        return token + "/menu/" + token
    if product == "wedding":
        # Runtime Wedding policy is validated separately against its exact media paths.
        return "orders/" + token + "/" + token + "/original"
    raise ValueError("Unknown product")

def object_inventory(helper, dc, bucket, workspace):
    result = {}
    for item in helper.entries(dc, bucket):
        name = item["key"]
        if name in result:
            raise ValueError("Duplicate object inventory")
        with tempfile.TemporaryFile(dir=workspace) as stream:
            helper.mc(dc, "cat", "snapshot/" + bucket + "/" + name, stdout=stream)
            if stream.tell() != item["size"]:
                raise ValueError("Object size changed")
            stream.seek(0)
            result[name] = hashlib.file_digest(stream, "sha256").hexdigest()
    return result

def verify_runtime(docker, product, cid, bucket, env, inspect):
    """Use the restored IAM state; never provision a new policy to hide loss.

    Secret input is stdin, not argv, logs or a host env file. The probe runs only
    in a verified disposable container/sidecar with no production network.
    """
    row = inspect(docker, cid)
    labels = row["Config"]["Labels"]
    if labels.get("com.docker.compose.project") or labels.get("io.mumix.restore-product") != product or not labels.get("io.mumix.restore-volume") or row["HostConfig"]["NetworkMode"] != "none" or row["HostConfig"].get("PortBindings"):
        raise ValueError("Runtime probe requires isolated storage")
    user, password = credentials(product, env)
    if not all(re.fullmatch(r"[A-Za-z0-9_.~-]+", x) for x in (user, password)):
        raise ValueError("Invalid runtime storage credential format")
    token = secrets.token_hex(16)
    allowed = probe_path(product, token)
    denied = "backup-forbidden-" + token
    script = r'''
set -eu
umask 077
read -r appuser
read -r appsecret
export MC_HOST_root="http://$MINIO_ROOT_USER:$MINIO_ROOT_PASSWORD@127.0.0.1:9000"
export MC_HOST_app="http://$appuser:$appsecret@127.0.0.1:9000"
bucket=$1
good=$2
bad=$3
export MC_CONFIG_DIR="$(mktemp -d)"
trap 'mc rm "root/$bucket/$good" "root/$bucket/$bad" >/dev/null 2>&1 || true; rm -rf "$MC_CONFIG_DIR"' EXIT
printf '%s' probe | mc pipe "app/$bucket/$good" >/dev/null
test "$(mc cat "app/$bucket/$good")" = probe
printf '%s' private | mc pipe "root/$bucket/$bad" >/dev/null
test "$(mc cat "root/$bucket/$bad")" = private
if mc cat "app/$bucket/$bad" >/dev/null 2>&1; then exit 1; fi
if printf '%s' denied | mc pipe "app/$bucket/$bad" >/dev/null 2>&1; then exit 1; fi
test "$(mc cat "root/$bucket/$bad")" = private
'''
    docker("exec", "-i", cid, "sh", "-ec", script, "probe", bucket, allowed, denied,
           input=(user + "\n" + password + "\n").encode(),
           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
