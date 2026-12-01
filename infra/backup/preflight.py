"""Read-only host and disk sizing. No configuration, backup or restore is run."""
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

from adapters import VOLUMES
from staging import encrypted_mount

GIB = 1024 ** 3
DATA = {
    p: {s: (name, "/var/lib/postgresql/data" if s == "postgres" else "/data")
        for s, name in services.items()}
    for p, services in VOLUMES.items()
}
DATA["wedding"].update({"redis-app": ("wedding_auth-redis-data", "/data"),
                        "redis-queue": ("wedding_redis-data", "/data")})
CID = re.compile(r"[0-9a-f]{64}")

def run(*args):
    return subprocess.run(args, check=True, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, timeout=90).stdout.strip()

def disk_plan(sizes, free, total):
    """Conservative planning estimate, not a guaranteed archive upper bound.
    Model seven daily copies and one migration copy per product, plus eight
    largest-product copies for staging/restore, and a host free-space reserve.
    More migration/manual backups or growing data require additional space.
    """
    if (not sizes or any(p not in DATA or type(n) is not int or n < 0
                         for p,n in sizes.items()) or type(free) is not int or
            type(total) is not int or not 0 <= free <= total):
        raise ValueError("Invalid capacity input")
    # Volume allocation is only a proxy for dump/tar size; 25% planning margin.
    adjusted = {p: (5*n + 3)//4 for p,n in sizes.items()}
    retained = 8 * sum(adjusted.values())
    scratch = 8 * max(adjusted.values())
    reserve = max(10*GIB, (total+9)//10)
    required = retained + scratch + reserve
    return {"estimated_retained_bytes": retained, "estimated_peak_scratch_bytes": scratch,
            "host_reserve_bytes": reserve, "estimated_total_required_free_bytes": required,
            "available_bytes": free, "estimate_fits": free >= required}

def data_mount(product, service, mounts):
    expected, destination = DATA[product][service]
    found = [m for m in mounts if m.get("Destination") == destination]
    if len(found) != 1 or found[0].get("Type") != "volume" or found[0].get("Name") != expected:
        raise ValueError("Unexpected persistent data mount")
    return destination

def measure(product, service, runner=run):
    ids = runner("docker","ps","-q","--no-trunc","--filter","label=com.docker.compose.project="+product,
                 "--filter","label=com.docker.compose.service="+service).splitlines()
    if len(ids)!=1 or not CID.fullmatch(ids[0]):
        raise ValueError("Expected one running data container")
    cid = ids[0]
    # Only request mount metadata, never Config.Env, container logs or customer rows.
    mounts = json.loads(runner("docker","inspect","--format","{{json .Mounts}}",cid))
    destination = data_mount(product,service,mounts)
    volume_name = DATA[product][service][0]
    labels = json.loads(runner("docker","volume","inspect","--format","{{json .Labels}}",volume_name))
    if not labels or labels.get("com.docker.compose.project") != product:
        raise ValueError("Unexpected volume ownership")
    size = runner("docker","exec",cid,"du","-sk",destination).split()
    if not size or not size[0].isdigit():
        raise ValueError("Cannot measure data volume")
    return int(size[0])*1024

def encryption_status(path):
    try:
        encrypted_mount(path)
        return "verified-dm-crypt"
    except (OSError, ValueError, subprocess.SubprocessError, KeyError):
        return "not-verified"

def inspect_host(runner=run):
    home=Path.home().resolve()
    root=Path(runner("docker","info","--format","{{.DockerRootDir}}"))
    endpoint=runner("docker","context","inspect","--format","{{.Endpoints.docker.Host}}")
    if endpoint!="unix:///var/run/docker.sock" or os.environ.get("DOCKER_HOST","") not in ("","unix:///var/run/docker.sock"):
        raise ValueError("Preflight requires local Docker socket")
    products={}
    incomplete=[]
    for p,services in DATA.items():
        if not runner("docker","ps","-aq","--filter","label=com.docker.compose.project="+p):
            continue
        try:
            products[p]={s:measure(p,s,runner) for s in services}
        except (ValueError, OSError, KeyError, subprocess.SubprocessError):
            incomplete.append(p)
    disk=shutil.disk_usage(home)
    report={"cpu_count":os.cpu_count(),"docker_root":str(root),
            "home_encryption":encryption_status(home),"docker_root_encryption":encryption_status(root),
            "home_free_bytes":disk.free,"home_total_bytes":disk.total,
            "data_volume_allocated_bytes":products,"unmeasured_products":incomplete,
            "planning_only":True,"activation_authorized":False}
    if products and not incomplete:
        report["single_filesystem_capacity_estimate"]=disk_plan({p:sum(v.values()) for p,v in products.items()},disk.free,disk.total)
    report["notes"]=["No secret values or customer records read.",
                     "Estimate assumes all archives and scratch share the home filesystem; actual staging and Docker mounts need separate capacity checks.",
                     "Do not format or relocate the production filesystem to pass this check.",
                     "Does not certify read-only maintenance, restore or production activation."]
    return report

if __name__=="__main__":
    try:
        print(json.dumps(inspect_host(),indent=2,sort_keys=True))
    except (ValueError,OSError,subprocess.SubprocessError,KeyError):
        raise SystemExit("Preflight could not measure local Docker or filesystem; no changes made.") from None
