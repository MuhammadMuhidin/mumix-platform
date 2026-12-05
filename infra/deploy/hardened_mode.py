"""Read-only selection of an already cut-over product storage topology.

Never creates volumes, starts a container, restores data, or chooses a mixed
topology. Production cutover remains an explicit, verified maintenance operation.
"""
import json
import subprocess
import sys

PG = "mumix-postgres:17.12-alpine3.23-dhi-d07e85f0"
SILO = "docker.io/pgsty/silo:RELEASE.2026-11-12T00-00-00Z@sha256:c20d112390b9a9ce8c11b8af95ad35bcaa62f4759663c09c936cd8d2b511f329"
PRODUCTS = ("wedding", "cash", "order", "booking")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def choose(product, volumes, containers, image_ids):
    require(product in PRODUCTS, "Unknown product")
    target = {product + "_postgres17_dhi", product + "_silo"}
    if not target.intersection(volumes):
        require(not any(m.get("Name") in target for c in containers for m in c.get("Mounts", [])),
                "Hardened volume is missing; recovery required")
        return False
    require(target.issubset(volumes), "Incomplete hardened storage; normal rollout blocked")
    for service, volume, destination, image in (
        ("postgres", product + "_postgres17_dhi", "/var/lib/postgresql", PG),
        ("minio", product + "_silo", "/data", SILO),
    ):
        matches = [c for c in containers if c.get("Config", {}).get("Labels", {}).get("com.docker.compose.service") == service]
        require(len(matches) == 1, "Hardened cutover not complete: " + service)
        c = matches[0]
        require(c.get("Name") == "/" + product + "-" + service
                and c["Config"]["Labels"].get("com.docker.compose.project") == product,
                "Unexpected container identity: " + service)
        require(c.get("State", {}).get("Running") is True
                and c.get("State", {}).get("Health", {}).get("Status", "healthy") == "healthy",
                "Hardened service not ready: " + service)
        mounts = [m for m in c.get("Mounts", []) if m.get("Destination") == destination]
        require(len(mounts) == 1 and mounts[0].get("Type") == "volume"
                and mounts[0].get("Name") == volume and mounts[0].get("RW") is True,
                "Hardened mount mismatch: " + service)
        require(c.get("Config", {}).get("Image") == image and c.get("Image") == image_ids.get(image)
                and bool(image_ids.get(image)), "Hardened image mismatch: " + service)
        require(not any(m.get("Destination") == "/var/lib/postgresql/data" for m in c.get("Mounts", [])),
                "Legacy PostgreSQL mount is still present")
    return True


def resolve(product, env=None):
    require(product in PRODUCTS, "Unknown product")
    def docker(*args):
        return subprocess.check_output(["docker", *args], env=env, text=True).strip()
    volumes = set(docker("volume", "ls", "--format", "{{.Name}}").splitlines())
    target = {product + "_postgres17_dhi", product + "_silo"}
    if not target.intersection(volumes):
        return False
    ids = docker("ps", "-aq", "--filter", "label=com.docker.compose.project=" + product).split()
    containers = json.loads(docker("inspect", *ids)) if ids else []
    images = {image: docker("image", "inspect", "--format", "{{.Id}}", image) for image in (PG, SILO)}
    return choose(product, volumes, containers, images)


def main():
    try:
        print("hardened" if resolve(sys.argv[1]) else "legacy")
    except (ValueError, KeyError, TypeError, OSError, subprocess.CalledProcessError):
        sys.exit("Topology hardened belum lengkap atau tidak sehat; hentikan operasi dan periksa cutover. Volume tidak diubah.")


if __name__ == "__main__":
    main()
