"""Check original PostgreSQL roles and passwords only inside disposable restore DBs."""
import json
import re
import subprocess

def role_credentials(product, env):
    if product == "booking":
        keys = ("MIGRATOR", "RUNTIME")
    elif product == "cash":
        keys = ("MIGRATOR", "CONTROL", "TENANT", "PUBLIC")
    elif product == "order":
        keys = ("MIGRATOR", "CONTROL", "TENANT")
    else:
        raise ValueError("Unknown standard DB product")
    return [(product + "_" + k.lower(), env[k + "_PASSWORD"]) for k in keys]

def verify_runtime_roles(docker, product, pg, env):
    rows = json.loads(docker("inspect", pg, text=True, stdout=subprocess.PIPE).stdout)
    if len(rows) != 1 or rows[0]["Id"] != pg:
        raise ValueError("Invalid isolated DB identity")
    row = rows[0]
    labels = row["Config"]["Labels"]
    if labels.get("com.docker.compose.project") or labels.get("io.mumix.restore-product") != product or not labels.get("io.mumix.restore-job") or row["HostConfig"]["NetworkMode"] != "none" or row["HostConfig"].get("PortBindings"):
        raise ValueError("Refuse runtime role test against non-isolated DB")
    script = r'''
set -eu
read -r PGPASSWORD
export PGPASSWORD
exec psql -XqAt -w -h 127.0.0.1 -U "$1" -d "$2" -v ON_ERROR_STOP=1 -c 'SELECT current_user'
'''
    for role, password in role_credentials(product, env):
        if not re.fullmatch(r"[a-f0-9]{64}", password):
            raise ValueError("Invalid restored DB credential")
        actual = docker("exec", "-i", pg, "sh", "-ec", script, "probe", role, product,
                        input=(password + "\n").encode(), stdout=subprocess.PIPE,
                        stderr=subprocess.DEVNULL).stdout.decode().strip()
        if actual != role:
            raise ValueError("Restored role identity differs")
        # Explicitly detect a trust-authenticated TCP connection.
        try:
            docker("exec", "-i", pg, "sh", "-ec", script, "probe", role, product,
                   input=b"invalid-restore-password\n", stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            pass
        else:
            raise ValueError("Restored DB accepted wrong runtime password")
