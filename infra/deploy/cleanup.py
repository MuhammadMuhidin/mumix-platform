"""Conservative cleanup of superseded Order/Booking frontend release tags.

No global prune, volume deletion, engine/operator image deletion or force.
All other products are intentionally unsupported until their release state
and rollback protection are reviewed.
"""
import argparse
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import stat
import subprocess
import sys

spec = importlib.util.spec_from_file_location("platform_audit", Path(__file__).with_name("platform-audit.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
SUPPORTED = ("order", "booking")


def docker(*args):
    result = subprocess.run(["docker", *args], check=True, capture_output=True, text=True, timeout=60)
    return result.stdout.strip()


def plan(product, release, run=docker):
    current = release["current"]
    previous = release["previous"]
    protected = {current["image"], previous["image"]}
    repo = product + "-frontend"
    for entry in (current, previous):
        fmt = '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}' if product == "booking" else "{{.Id}}"
        expected = entry["image"] + " " + entry["revision"] if product == "booking" else entry["image"]
        if run("image", "inspect", "--format", fmt, repo + ":" + entry["revision"]) != expected:
            raise ValueError("protected image mismatch")
    live = run("container", "inspect", "--format",
               '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}} {{.Image}} {{.State.Status}}',
               repo)
    if live != f"{product} frontend {current['image']} running":
        raise ValueError("active container mismatch")
    ids = run("ps", "-aq").splitlines()
    for cid in ids:
        if not cid or any(ch not in "0123456789abcdef" for ch in cid) or len(cid) not in (12, 64):
            raise ValueError("invalid container id")
        image = run("container", "inspect", "--format", "{{.Image}}", cid)
        if not image.startswith("sha256:") or not audit.SHA.fullmatch(image[7:]):
            raise ValueError("invalid container image")
        protected.add(image)
    rows = []
    output = run("image", "ls", "--no-trunc", "--filter", f"reference={repo}:*", "--format", "{{.Repository}} {{.Tag}} {{.ID}}")
    for line in output.splitlines():
        name, tag, image = line.split()
        if name != repo or not audit.REV.fullmatch(tag):
            continue
        if not image.startswith("sha256:") or not audit.SHA.fullmatch(image[7:]):
            raise ValueError("invalid image inventory")
        if image not in protected and tag not in {current["revision"], previous["revision"]}:
            rows.append({"tag": f"{repo}:{tag}", "image": image})
    return sorted(rows, key=lambda x: x["tag"])


def execute(product, apply=False, root=audit.ROOT, run=docker):
    if product not in SUPPORTED:
        return {"product": product, "status": "WARN", "reason": "cleanup not enabled for native release guard"}
    folder = audit.state(root, product)
    lockpath = folder / "operator.lock"
    # Do not create a lock or a state directory on an uninitialized installation.
    info = lockpath.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
        raise ValueError("unsafe operator lock")
    fd = os.open(lockpath, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if os.path.lexists(folder / "pending.json"):
            raise ValueError("rollout pending")
        release = audit.release_status(root, product)
        if release["status"] != "PASS" or not release.get("previous"):
            raise ValueError("current and previous releases required")
        candidates = plan(product, release, run)
        removed = []
        if apply:
            for candidate in candidates:
                # Recheck all protections, including any newly created container.
                if candidate not in plan(product, release, run):
                    raise ValueError("candidate no longer eligible")
                run("image", "rm", "--no-prune", candidate["tag"])
                removed.append(candidate["tag"])
        return {"product": product, "status": "PASS", "dry_run": not apply,
                "candidates": candidates, "removed": removed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", choices=(*audit.PRODUCTS, "all"))
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.apply and args.product not in SUPPORTED:
        parser.error("apply requires explicit order or booking")
    rows = []
    for product in audit.PRODUCTS if args.product == "all" else (args.product,):
        try:
            rows.append(execute(product, args.apply))
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
            rows.append({"product": product, "status": "FAIL",
                         "reason": "cleanup refused or interrupted; inspect inventory before retry"})
    print(json.dumps({"checks": rows}, indent=2))
    return int(any(row["status"] == "FAIL" for row in rows))


if __name__ == "__main__":
    raise SystemExit(main())
