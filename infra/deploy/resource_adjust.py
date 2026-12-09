"""Interactive, scoped production resource adjustment; no build or rollout."""
import fcntl
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
from decimal import Decimal, ROUND_CEILING

from resources import SERVICES, docker, healthy, identity, inspect, require, size

ROOT = Path(__file__).resolve().parents[2]
PROJECTS = ("shared", "landing", "wedding", "order", "booking", "cash")
MIB = 1024**2
STEP = 64 * MIB


def inputs(ram_percent, cpu_percent):
    for value, label in ((ram_percent, "RAM"), (cpu_percent, "CPU")):
        require(re.fullmatch(r"[0-9]{1,2}", value) and 1 <= int(value) <= 80,
                "Target " + label + " harus 1-80%.")
    return int(ram_percent), int(cpu_percent)


def limits(project, service, used, cpu_used, ram_percent, cpu_percent, capacity):
    # Round up, with floors to keep idle services ready for initial traffic.
    floor = 3072 * MIB if project == "shared" else (
        128 * MIB if service in ("frontend", "core", "backend", "worker")
        and project != "landing" else 64 * MIB)
    memory = max(floor, int((Decimal(used) * 100 / ram_percent / STEP)
                            .to_integral_value(rounding=ROUND_CEILING)) * STEP)
    # Wedding backend runs three services and CPU-bound MP3 transcoding on demand.
    cpu_floor = Decimal("1") if project == "shared" or (project, service) == ("wedding", "backend") else Decimal("0.2")
    # Docker CPU percent is relative to one core (100% = 1 vCPU).
    # cpu_used is already converted to vCPU. Round up to 0.1 vCPU.
    target_cpu = max(cpu_floor, (cpu_used * 100 / cpu_percent * 10)
                     .to_integral_value(rounding=ROUND_CEILING) / 10)
    require(memory <= capacity[1] and target_cpu <= capacity[0],
            "Target melebihi kapasitas Docker: " + project + "-" + service)
    return target_cpu, memory


def config_path(root, project):
    if project == "shared":
        return root / "infra/scanner/.env"
    path = root / "apps" / project / ".env"
    if project in ("order", "booking"):
        legacy = path.parent / ".state" / project / "stack.env"
        if legacy.exists() or legacy.is_symlink():
            require(not (path.exists() or path.is_symlink()),
                    "Dua konfigurasi ditemukan: " + project)
            return legacy
    return path


def read_private(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and stat.S_IMODE(info.st_mode) == 0o600
            and info.st_uid == os.geteuid(), "File wajib milik operator, reguler 0600: " + str(path))
    return path.read_bytes()


def aliases(project, service, kind):
    if project == "shared":
        return ("SHARED_SCANNER_" + kind,)
    key = service.upper().replace("-", "_") + "_" + kind
    if project in ("order", "booking", "cash"):
        old = {"frontend": "APP", "postgres": "DB", "minio": "STORAGE"}[service]
        return (key, ("ORDER_" if project == "order" else "") + old + "_" + kind)
    return (key,)


def rewrite(original, project, values):
    # Preserve every non-resource byte, including comments and line endings.
    lines = original.splitlines(keepends=True)
    for service, (cpu, mem) in values.items():
        for kind, value in (("CPUS", format(cpu, "f")), ("MEMORY", str(mem // MIB) + "m")):
            keys = aliases(project, service, kind)
            pattern = re.compile(rb"^(" + b"|".join(k.encode() for k in keys) + rb")=([^\r\n]*)(\r?\n)?$")
            hits = [(i, pattern.fullmatch(line)) for i, line in enumerate(lines)]
            hits = [(i, match) for i, match in hits if match]
            require(len({match[1] for _, match in hits}) == len(hits)
                    and (len(hits) <= 1 or project == "cash"),
                    "Resource key ambigu: " + project + "/" + keys[0])
            # Cash accepts both aliases and gives legacy precedence; set both if present.
            for i, match in hits:
                lines[i] = match[1] + b"=" + value.encode() + (match[3] or b"")
            if not hits:
                if lines and not lines[-1].endswith(b"\n"):
                    lines[-1] += b"\n"
                lines.append(keys[0].encode() + b"=" + value.encode() + b"\n")
    return b"".join(lines)


def atomic_write(path, original, updated):
    require(read_private(path) == original, "Konfigurasi berubah saat adjustment: " + str(path))
    if original == updated:
        return
    fd, temporary = tempfile.mkstemp(prefix=".resource-adjust-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(updated)
            stream.flush()
            os.fsync(stream.fileno())
        require(read_private(path) == original, "Konfigurasi berubah saat adjustment: " + str(path))
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def load_preferences(path):
    if not path.exists() and not path.is_symlink():
        return (50, 50)
    try:
        data = json.loads(read_private(path))
        require(isinstance(data, dict) and set(data) == {"ram_percent", "cpu_percent"}
                and all(type(value) is int for value in data.values()),
                "Format preferensi resource tidak valid.")
        return inputs(str(data["ram_percent"]), str(data["cpu_percent"]))
    except (ValueError, UnicodeError):
        raise ValueError("Preferensi resource tidak valid; periksa " + str(path)) from None


def save_preferences(path, ram_percent, cpu_percent):
    inputs(str(ram_percent), str(cpu_percent))
    content = (json.dumps({"ram_percent": ram_percent, "cpu_percent": cpu_percent},
                          indent=2) + "\n").encode()
    if path.exists() or path.is_symlink():
        atomic_write(path, read_private(path), content)
        return
    # Create privately and publish atomically without overwriting another file.
    fd, temporary = tempfile.mkstemp(prefix=".resource-adjust-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.link(temporary, path)
    finally:
        os.unlink(temporary)


def sample(containers):
    usage = {cid: (0, Decimal(0)) for cid in containers}
    for _ in range(3):
        rows = [json.loads(line) for line in docker(
            "stats", "--no-stream", "--no-trunc", "--format", "{{json .}}", *containers
        ).splitlines()]
        seen = set()
        for row in rows:
            cid = row["ID"]
            require(cid in usage and cid not in seen, "Hasil Docker stats tidak cocok.")
            seen.add(cid)
            current = size(row["MemUsage"].split(" / ")[0])
            require(current > 0, "Sampel RAM kosong: " + cid)
            raw_cpu = row["CPUPerc"]
            require(re.fullmatch(r"[0-9]+(?:\.[0-9]+)?%", raw_cpu),
                    "Sampel CPU tidak valid: " + cid)
            cpu = Decimal(raw_cpu[:-1]) / 100
            usage[cid] = (max(usage[cid][0], current), max(usage[cid][1], cpu))
        require(seen == set(containers), "Sampel Docker stats tidak lengkap.")
    return usage


def operation(project, action):
    command = (["bash", "infra/scanner/manage.sh", action] if project == "shared"
               else ["bash", "infra/deploy/product.sh", project, action])
    subprocess.run(command, cwd=ROOT, check=True)


def main():
    require(not os.environ.get("PRODUCT"), "resource-adjust berlaku untuk semua produk; jangan isi PRODUCT.")
    require(not any(k in os.environ for k in ("DOCKER_HOST", "DOCKER_CONTEXT", "CASH_STATE_ROOT",
                "CASH_CONFIG", "CASH_ENV_FILE", "CASH_PROJECT")), "Hapus override Docker/Cash sebelum adjustment.")
    require(not any(k.startswith("COMPOSE_") for k in os.environ),
            "Hapus override COMPOSE_* sebelum adjustment.")
    for project in PROJECTS:
        for service in SERVICES[project]:
            for kind in ("CPUS", "MEMORY"):
                require(not any(key in os.environ for key in aliases(project, service, kind)),
                        "Hapus override resource shell sebelum adjustment.")
    require(not any(key in os.environ for key in ("WEDDING_NODE_CPUS", "WEDDING_BACKEND_CPUS",
            "WEDDING_WORKER_CPUS")), "Hapus override CPU Wedding.")
    dry = os.environ.get("RESOURCE_ADJUST_DRY_RUN", "0")
    require(dry in ("0", "1"), "RESOURCE_ADJUST_DRY_RUN harus 0 atau 1.")
    capacity_cpu, capacity_mem = docker("info", "--format", "{{.NCPU}} {{.MemTotal}}").split()
    capacity = (Decimal(capacity_cpu), int(capacity_mem))
    preferences = ROOT / "infra/deploy/.resource-adjust.json"
    last_ram, last_cpu = load_preferences(preferences)
    ram_percent, cpu_percent = inputs(
        input(f"Target penggunaan RAM (%) [{last_ram}]: ").strip() or str(last_ram),
        input(f"Target penggunaan CPU (%) [{last_cpu}]: ").strip() or str(last_cpu))
    print("Minimum CPU 0.2 vCPU; Wedding backend minimum 1 vCPU; scanner minimum 3 GiB / 1 vCPU.")
    print("RAM/CPU berdasarkan nilai tertinggi dari 3 sampel, bukan peak produksi.")
    # Check all configuration paths and all active containers before changing any file.
    configs, rows = {}, {}
    for project in PROJECTS:
        path = config_path(ROOT, project)
        configs[project] = (path, read_private(path))
        for service in SERVICES[project]:
            row = inspect(project + "-" + service)
            identity(row, project, service)
            require(healthy(row), "Container belum sehat: " + project + "-" + service)
            rows[project, service] = row
    # Verify the actual releases before preparing changes; no network/public check.
    for project in PROJECTS:
        operation(project, "verify")
    usage = sample([row["Id"] for row in rows.values()])
    plans = {}
    print(f'{"CONTAINER":24} {"RAM USED":>9} {"RAM MiB":>9} {"RAM %":>7} '
          f'{"CPU USED":>9} {"vCPU":>6} {"CPU %":>7}')
    for project in PROJECTS:
        values = {}
        for service in SERVICES[project]:
            row = rows[project, service]
            used, cpu_used = usage[row["Id"]]
            target_cpu, memory = limits(project, service, used, cpu_used, ram_percent, cpu_percent, capacity)
            values[service] = (target_cpu, memory)
            print(f'{project+"-"+service:24} {used/MIB:9.1f} {memory//MIB:9} '
                  f'{used/memory*100:7.1f} {cpu_used:9.4f} {target_cpu:6} '
                  f'{cpu_used/target_cpu*100:7.1f}')
        path, original = configs[project]
        plans[project] = (path, original, rewrite(original, project, values), values)
    if dry == "1":
        print("Simulasi selesai; tidak ada perubahan .env atau Docker.")
        return
    # Recheck all identities and config bytes before the first write.
    for project in PROJECTS:
        path, original, _, _ = plans[project]
        require(read_private(path) == original, "Konfigurasi berubah: " + project)
        for service in SERVICES[project]:
            row = inspect(project + "-" + service)
            identity(row, project, service)
            require(row["Id"] == rows[project, service]["Id"] and healthy(row),
                    "Container berubah: " + project + "-" + service)
    completed = []
    for project in PROJECTS:
        path, original, updated, values = plans[project]
        try:
            atomic_write(path, original, updated)
            operation(project, "resources")
            operation(project, "verify")
            for service, (target_cpu, memory) in values.items():
                row = inspect(project + "-" + service)
                identity(row, project, service)
                require(row["HostConfig"]["Memory"] == memory and
                        row["HostConfig"]["NanoCpus"] == int(target_cpu * 10**9),
                        "Limit efektif berbeda: " + project + "-" + service)
            completed.append(project)
        except (OSError, ValueError, subprocess.CalledProcessError, KeyError):
            print("Adjustment berhenti di " + project + "; mungkin parsial. Selesai: "
                  + (", ".join(completed) or "-")
                  + ". Konfigurasi target dipertahankan; periksa status dan ulangi setelah aman.",
                  file=sys.stderr)
            raise
    print("Resource seluruh Mumix sesuai konfigurasi; verifikasi internal OK.")
    try:
        save_preferences(preferences, ram_percent, cpu_percent)
    except (OSError, ValueError):
        raise ValueError("Resource sudah diterapkan, tetapi preferensi gagal disimpan; "
                         "periksa " + str(preferences)) from None
    print(f"Target terakhir tersimpan: RAM {ram_percent}%, CPU {cpu_percent}%.")


if __name__ == "__main__":
    try:
        # Serialize adjustment invocations in the checkout, without a persistent lock file.
        # Do not run deploy/update or manually edit .env concurrently.
        fd = os.open(ROOT / "infra/deploy", os.O_RDONLY | os.O_DIRECTORY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            main()
        finally:
            os.close(fd)
    except (ValueError, ArithmeticError, OSError, EOFError, KeyError,
            TypeError, subprocess.CalledProcessError) as exc:
        sys.exit("Resource adjust gagal: " + (str(exc) if isinstance(exc, ValueError)
                                              else type(exc).__name__))
