"""Apply effective Compose CPU/RAM limits to healthy existing containers only."""
import json
import re
import subprocess
import sys
import time
from decimal import Decimal

SERVICES = {
    "landing": ("frontend",),
    "wedding": ("frontend", "core", "backend", "worker", "postgres", "redis-app", "redis-queue", "minio"),
    "cash": ("frontend", "postgres", "minio", "scanner"),
    "order": ("frontend", "postgres", "minio"),
    "booking": ("frontend", "postgres", "minio", "scanner"),
}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()

def size(value):
    match = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*([kmgt]?i?b?|[KMGT]i?B?)", str(value), re.I)
    require(match is not None, "Satuan memori tidak valid.")
    number, unit = match.groups()
    unit = unit.lower()
    power = {"": 0, "b": 0, "k": 1, "m": 2, "g": 3, "t": 4}[unit[:1]]
    base = 1024 if unit.endswith("ib") or len(unit) == 1 else 1000
    return int(Decimal(number) * base ** power)

def inspect(container):
    rows = json.loads(docker("inspect", "--type", "container", container))
    require(len(rows) == 1, "Identitas container ambigu.")
    return rows[0]

def identity(row, project, service):
    labels = row["Config"].get("Labels") or {}
    name = project + "-" + service
    require(row["Name"] == "/" + name and labels.get("com.docker.compose.project") == project
            and labels.get("com.docker.compose.service") == service
            and labels.get("com.docker.compose.oneoff", "false").lower() == "false",
            "Identitas container tidak cocok: " + name)

def healthy(row):
    state = row["State"]
    health = state.get("Health")
    # Some existing storage/scanner images do not declare a Docker healthcheck.
    # Their product readiness probe is checked by the caller under the same lock.
    unmonitored = {"/order-minio", "/booking-minio", "/booking-scanner", "/cash-scanner"}
    return state["Running"] and not state.get("OOMKilled", False) and (
        health.get("Status") == "healthy" if health else row["Name"] in unmonitored)

def plan(project, model, capacity, reader=inspect, usage=None):
    require(model["name"] == project, "Project Compose berbeda.")
    cpus, memory = capacity
    result = []
    for service in SERVICES[project]:
        name = project + "-" + service
        spec = model["services"][service]
        require(spec.get("container_name") == name, "Nama Compose berbeda: " + name)
        row = reader(name)
        identity(row, project, service)
        require(healthy(row), "Container belum sehat: " + name)
        host = row["HostConfig"]
        old_cpu, old_mem = host["NanoCpus"], host["Memory"]
        target_cpu = Decimal(str(spec.get("cpus", 0) or 0))
        target_mem = size(spec.get("mem_limit", 0) or 0)
        require(target_cpu.is_finite() and 0 <= target_cpu <= cpus, "CPU di luar kapasitas: " + name)
        nanos = target_cpu * 1000000000
        require(nanos == int(nanos) and (not nanos or target_cpu >= Decimal("0.01")), "CPU tidak valid: " + name)
        require(0 <= target_mem <= memory and (not target_mem or target_mem >= 6 * 1024**2), "RAM di luar kapasitas/minimum Docker: " + name)
        require(not (not nanos and old_cpu or not target_mem and old_mem), "Penghapusan limit aktif perlu rollout terverifikasi: " + name)
        flags = []
        if nanos != old_cpu:
            flags += ["--cpus", format(target_cpu, "f")]
        if target_mem != old_mem:
            if target_mem and (not old_mem or target_mem < old_mem):
                current = usage(row["Id"]) if usage else size(docker("stats", "--no-stream", "--format", "{{.MemUsage}}", row["Id"]).split(" / ")[0])
                require(target_mem > current, "RAM baru tidak melebihi penggunaan saat ini: " + name)
            flags += ["--memory", str(target_mem)]
            swap = host.get("MemorySwap", 0)
            if swap > 0:
                require(old_mem > 0 and swap >= old_mem, "Limit swap tidak konsisten: " + name)
                flags += ["--memory-swap", str(target_mem + swap - old_mem)]
        result.append((service, row["Id"], int(nanos), target_mem, flags))
    return result

def apply(project, changes):
    attempted = []
    unmonitored = []
    try:
        for service, cid, cpu, mem, flags in changes:
            if flags:
                row = inspect(cid)
                identity(row, project, service)
                require(healthy(row), "Container tidak sehat sebelum update: " + service)
                attempted.append(service)
                docker("update", *flags, cid)
                print(project + "-" + service + ": resource diperbarui.", flush=True)
        deadline = time.monotonic() + 120
        while True:
            ready = True
            for service, cid, cpu, mem, flags in changes:
                row = inspect(cid)
                identity(row, project, service)
                require(row["HostConfig"]["NanoCpus"] == cpu and row["HostConfig"]["Memory"] == mem,
                        "Limit efektif berbeda: " + service)
                ready = ready and healthy(row)
                if not row["State"].get("Health") and service not in unmonitored:
                    unmonitored.append(service)
            if ready:
                break
            require(time.monotonic() < deadline, "Healthcheck belum pulih.")
            time.sleep(2)
        if unmonitored:
            print("Tanpa healthcheck Docker (status running, verifikasi readiness produk): " + ", ".join(unmonitored))
        print("Resource " + project + " sesuai konfigurasi; status dan healthcheck yang tersedia OK.")
    except (ValueError, subprocess.CalledProcessError, KeyError, TypeError) as error:
        # Docker commands are not atomic across containers. Never claim rollback.
        print("Perubahan mungkin parsial pada: " + (", ".join(attempted) or "tidak ada") + ". Periksa docker inspect dan ulangi setelah aman.", file=sys.stderr)
        raise error

def main():
    project = sys.argv[1]
    require(project in SERVICES, "Produk tidak dikenal.")
    model = json.load(sys.stdin)
    cpus, memory = docker("info", "--format", "{{.NCPU}} {{.MemTotal}}").split()
    changes = plan(project, model, (Decimal(cpus), int(memory)))
    apply(project, changes)

if __name__ == "__main__":
    try:
        main()
    except (ValueError, ArithmeticError, subprocess.CalledProcessError, KeyError, TypeError, IndexError) as exc:
        sys.exit("Resource gagal: " + (str(exc) if isinstance(exc, ValueError) else type(exc).__name__))
