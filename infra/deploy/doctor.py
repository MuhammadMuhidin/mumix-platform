"""Read-only production inventory; never print environment, logs or credentials."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import time

ROOT = Path(__file__).resolve().parents[2]
SERVICES = {
    "landing": ("frontend",),
    "wedding": ("frontend", "core", "backend", "worker", "postgres", "redis-app", "redis-queue", "minio"),
    "order": ("frontend", "postgres", "minio"),
    "booking": ("frontend", "postgres", "minio"),
    "cash": ("frontend", "postgres", "minio"),
}
HEALTH = {"landing": ("www", "/healthz"), "wedding": ("wedding", "/health"),
          "order": ("order", "/api/health/ready"), "booking": ("booking", "/api/health"),
          "cash": ("cash", "/api/health/ready")}
FORMAT = ('{{json (index .Config.Labels "com.docker.compose.project")}}'
          '\t{{json (index .Config.Labels "com.docker.compose.service")}}'
          '\t{{.State.Status}}\t{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}'
          '\t{{.State.OOMKilled}}\t{{.RestartCount}}\t{{len .HostConfig.PortBindings}}'
          '\t{{.Image}}')


def command(args):
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=20)
        return result.stdout.strip() if result.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def inspect(project, service, run=command):
    name = f"{project}-{service}"
    raw = run(["docker", "container", "inspect", "--format", FORMAT, name])
    if raw is None:
        return {"check": name, "status": "FAIL", "reason": "container missing or Docker unavailable"}
    try:
        p, s, state, health, oom, restarts, ports, image = raw.split("\t")
        if json.loads(p) != project or json.loads(s) != service:
            raise ValueError("identity")
        restarts, ports = int(restarts), int(ports)
        if min(restarts, ports) < 0 or oom not in ("true", "false"):
            raise ValueError("state")
        if not image.startswith("sha256:") or len(image) != 71 or any(c not in "0123456789abcdef" for c in image[7:]):
            raise ValueError("image")
        if state not in ("running", "created", "restarting", "removing", "paused", "exited", "dead"):
            raise ValueError("state")
        if health not in ("healthy", "unhealthy", "starting", "none"):
            raise ValueError("health")
    except (ValueError, TypeError):
        return {"check": name, "status": "FAIL", "reason": "invalid container identity or state"}
    fail = state != "running" or health in ("unhealthy", "starting") or oom == "true" or ports > 0
    status = "FAIL" if fail else ("WARN" if restarts or health == "none" else "PASS")
    return {"check": name, "status": status, "state": state, "health": health,
            "oom": oom == "true", "restarts": restarts, "published_bindings": ports, "image": image}


def public_probe(product, run=command):
    subdomain, path = HEALTH[product]
    status = run(["curl", "--disable", "--proto", "=https", "--silent", "--max-time", "15",
                  "--header", "Cache-Control: no-cache", "--output", "/dev/null",
                  "--write-out", "%{http_code}", f"https://{subdomain}.mumix.biz.id{path}"])
    return {"check": f"{product}-https", "status": "PASS" if status == "200" else "FAIL",
            "http": status if status and len(status) == 3 and status.isascii() and status.isdigit() else None}


def disk_check(root=ROOT):
    usage = shutil.disk_usage(root)
    percent = round(100 * usage.used / usage.total, 1)
    return {"check": "checkout-filesystem", "status": "FAIL" if percent >= 95 else "WARN" if percent >= 80 else "PASS",
            "used_percent": percent, "free_bytes": usage.free}


def backup_marker(root=ROOT, now=None, product="cash"):
    state = root / "apps" / product / ".state"
    if product != "wedding":
        state = state / product
    marker = state / "last-backup.json"
    try:
        if marker.is_symlink() or not marker.is_file():
            raise OSError()
        age = max(0, int((time.time() if now is None else now) - marker.stat().st_mtime))
    except OSError:
        age = None
    # A marker is not evidence that an archive remains available or restores.
    return {"check": f"{product}-backup-marker", "status": "WARN" if age is None or age > 86400 else "PASS",
            "age_seconds": age, "scope": "marker age only; not archive or restore verification"}


def memory_check(path=Path("/proc/meminfo")):
    try:
        values = {}
        for line in path.read_text().splitlines():
            key, _, value = line.partition(":")
            if key in ("MemTotal", "MemAvailable"):
                values[key] = int(value.split()[0])
        percent = round(100 * values["MemAvailable"] / values["MemTotal"], 1)
        if not 0 <= percent <= 100:
            raise ValueError()
        return {"check": "host-memory", "status": "FAIL" if percent < 5 else "WARN" if percent < 15 else "PASS",
                "available_percent": percent}
    except (OSError, ValueError, KeyError, IndexError, ZeroDivisionError):
        return {"check": "host-memory", "status": "WARN", "reason": "memory metrics unavailable"}


def collect(product, public=False, run=command, root=ROOT):
    selected = SERVICES if product == "all" else (product,)
    rows = [disk_check(root), memory_check()]
    for name in selected:
        rows.extend(inspect(name, service, run) for service in SERVICES[name])
        if public:
            rows.append(public_probe(name, run))
    if product != "landing":
        rows.append(inspect("shared", "scanner", run))
    for name in selected:
        if name != "landing":
            rows.append(backup_marker(root, product=name))
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", choices=(*SERVICES, "all"))
    parser.add_argument("--public", action="store_true")
    parser.add_argument("--strict", action="store_true", help="Return nonzero for warnings, for external alert scheduling.")
    args = parser.parse_args()
    rows = collect(args.product, args.public)
    print(json.dumps({"checks": rows}, indent=2))
    return 1 if any(row["status"] == "FAIL" or (args.strict and row["status"] == "WARN") for row in rows) else 0


if __name__ == "__main__":
    raise SystemExit(main())
