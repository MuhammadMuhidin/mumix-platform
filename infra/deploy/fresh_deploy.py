"""Three-command whole-platform production installation. No Docker reset or secret rotation."""
from contextlib import contextmanager
from decimal import Decimal
import json
import os
from pathlib import Path
import re
import subprocess
import sys

import operator_config
import operator_state
from resource_adjust import config_path, aliases, read_private, atomic_write
from resources import SERVICES, docker, size

ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = ("landing", "order", "booking", "cash", "kos", "laundry", "absen")
BUSINESS = PRODUCTS[1:]
PROJECTS = ("shared",) + PRODUCTS
MIB = 1024**2


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def allocation(cpus, memory):
    """Budget limits, not usage measurements. Reserve 35% RAM/20% CPU."""
    minima = {"scanner": 3072, "landing": 128, "frontend": 256, "postgres": 256, "minio": 256}
    maxima = {"scanner": 4096, "landing": 256, "frontend": 512, "postgres": 512, "minio": 512}
    items = [(p, s) for p in PROJECTS for s in SERVICES[p]]
    kinds = {(p, s): ("landing" if p == "landing" else s) for p, s in items}
    ram = {k: minima[kinds[k]] for k in items}
    ram_budget = memory * 65 // 100 // MIB
    cpu_budget = cpus * Decimal("0.8")
    standard_cpu = Decimal("1") + Decimal("0.2") * (len(items) - 1)
    compact = cpu_budget < standard_cpu
    cpu = {k: Decimal("1") if k[0] == "shared" else Decimal("0.1") if compact else Decimal("0.2") for k in items}
    require(sum(ram.values()) <= ram_budget and sum(cpu.values()) <= cpu_budget,
            "Kapasitas Docker belum cukup untuk limit minimum seluruh MUMIX dengan cadangan 35% RAM dan 20% CPU. Tidak ada secret yang diubah.")
    if compact:
        # Spread scarce CPU evenly before allowing any service its normal 0.2 floor.
        for _ in range(10):
            for k in items:
                if k[0] != "shared" and cpu[k] < Decimal("0.2") and sum(cpu.values()) + Decimal("0.01") <= cpu_budget:
                    cpu[k] += Decimal("0.01")
        print("Perhatian: CPU awal sebagian service di bawah 0.2 vCPU; "
              "throttling dan timeout mungkin terjadi. Pantau beban sebelum produksi.")
    for _ in range(64):
        changed = False
        for k in items:
            if ram[k] + 64 <= maxima[kinds[k]] and sum(ram.values()) + 64 <= ram_budget:
                ram[k] += 64
                changed = True
            maximum = Decimal("1.5") if k[0] == "shared" else Decimal("0.5")
            if cpu[k] + Decimal("0.1") <= maximum and sum(cpu.values()) + Decimal("0.1") <= cpu_budget:
                cpu[k] += Decimal("0.1")
                changed = True
        if not changed:
            break
    result = {}
    for p, s in items:
        target = result.setdefault(p, {})
        target[aliases(p, s, "CPUS")[0]] = format(cpu[p,s], "f")
        target[aliases(p, s, "MEMORY")[0]] = str(ram[p,s]) + "m"
    return result


def command(*args, env=None, check=True, quiet=False):
    return subprocess.run(args, cwd=ROOT, env=env, check=check,
                          stdout=subprocess.DEVNULL if quiet else None,
                          stderr=subprocess.DEVNULL if quiet else None)


def env_for(product=None, plan=None):
    env = dict(os.environ)
    for key in ("ADMIN_EMAIL", "ADMIN_USERNAME", "ADMIN_PASSWORD", "MUMIX_BOOTSTRAP_PLAN", "PRODUCT"):
        env.pop(key, None)
    if product:
        env["PRODUCT"] = product
    if plan is not None:
        env["MUMIX_BOOTSTRAP_PLAN"] = json.dumps(plan)
    return env


def product(action, name, plan=None):
    print(f"[{name}] {action}", flush=True)
    command("bash", "infra/deploy/product.sh", name, action, env=env_for(name, plan))


def scanner(action, quiet=False, check=True):
    return command("bash", "infra/scanner/manage.sh", action, env=env_for(),
                   quiet=quiet, check=check)


def smtp(action, quiet=False, check=True):
    return command(sys.executable, "-B", "infra/deploy/smtp-config.py", action,
                   env=env_for(), quiet=quiet, check=check)


def exists(path):
    return path.exists() or path.is_symlink()


def has_resources(project):
    names = (project, "mumix-cash-prod") if project == "cash" else (project,)
    volumes = docker("volume", "ls", "--format", "{{.Name}}").splitlines()
    return any(docker("ps", "-aq", "--filter", "label=com.docker.compose.project=" + name)
               or any(v.startswith(name + "_") for v in volumes) for name in names)


def has_durable_state(project):
    if project not in BUSINESS:
        return False
    directory = ROOT / "apps" / project / ".state" / project
    return any(exists(directory / name) for name in ("release.json", "pending.json", "deployment-started", "last-backup.json"))


def paths():
    return {p: config_path(ROOT, p) for p in PROJECTS}


def preflight():
    for p in BUSINESS:
        operator_state.product_preflight(ROOT, p)
    require(not any(os.environ.get(k) for k in ("CASH_PROJECT", "CASH_STATE_ROOT", "DEPLOYED_REVISION",
                                               "ORDER_RESUME_PENDING", "REQUIRE_SCHEMA_MATCH")),
            "Hapus override project/recovery sebelum operasi seluruh platform; gunakan PRODUCT untuk operasi khusus.")
    require(os.environ.get("VERIFY_PUBLIC", "0") in ("0", "1"), "VERIFY_PUBLIC harus 0 atau 1.")


def private_create(path, values):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as stream:
        stream.writelines(f"{key}={value}\n" for key, value in values.items())
        stream.flush()
        os.fsync(stream.fileno())


def missing_resources(project, settings):
    missing = []
    for service in SERVICES[project]:
        for kind in ("CPUS", "MEMORY"):
            keys = aliases(project, service, kind)
            options = {settings[k] for k in keys if settings.get(k)}
            require(len(options) <= 1, f"[{project}] Resource {keys[0]} konflik; konfigurasi tidak diubah.")
            if not options:
                missing.append(keys)
            else:
                value = next(iter(options))
                validator = operator_config.valid_cpu if kind == "CPUS" else operator_config.valid_memory
                require(validator(value), f"[{project}] Resource {keys[0]} tidak valid; konfigurasi tidak diubah.")
    return missing


def fill_empty_fields(original, changes):
    """Preserve all existing nonempty values and non-target bytes."""
    lines = original.splitlines(keepends=True)
    for key, value in changes.items():
        prefix = key.encode() + b"="
        found = False
        for i, line in enumerate(lines):
            if line.startswith(prefix):
                require(line[len(prefix):].rstrip(b"\r\n") == b"", "Konfigurasi berubah; pengisian dibatalkan.")
                lines[i] = prefix + value.encode() + line[len(prefix):]
                found = True
                break
        if not found:
            if lines and not lines[-1].endswith(b"\n"):
                lines[-1] += b"\n"
            lines.append(prefix + value.encode() + b"\n")
    return b"".join(lines)


def actual_limits(plan, configs, cpus, memory, *, prepared=None):
    total_cpu, total_ram = Decimal(0), 0
    for p, path in configs.items():
        settings = prepared[p] if prepared is not None and p in prepared else (operator_config.read(path) if exists(path) else plan[p])
        for service in SERVICES[p]:
            resolved = []
            for kind in ("CPUS", "MEMORY"):
                keys = aliases(p, service, kind)
                options = {settings[k] for k in keys if settings.get(k)}
                require(len(options) == 1, f"[{p}] Resource {keys[0]} kosong atau konflik; konfigurasi existing tidak ditimpa.")
                resolved.append(options.pop())
            c, m = resolved
            require(operator_config.valid_cpu(c) and operator_config.valid_memory(m),
                    f"[{p}] Resource tidak valid.")
            total_cpu += Decimal(c)
            total_ram += size(m.lower())
    require(total_cpu <= cpus and total_ram <= memory, "Total limit konfigurasi melebihi kapasitas Docker. Sesuaikan konfigurasi existing secara terencana.")
    print(f"Total limit MUMIX: {total_cpu} vCPU, {total_ram//MIB} MiB / {cpus} vCPU, {memory//MIB} MiB Docker.")
    if total_cpu > cpus * Decimal("0.8") or total_ram > memory * 65 // 100:
        print("Perhatian: konfigurasi existing melebihi target cadangan host; tidak diubah.")


def configure():
    raw_cpu, raw_mem = docker("info", "--format", "{{.NCPU}} {{.MemTotal}}").split()
    cpus, memory = Decimal(raw_cpu), int(raw_mem)
    configs = paths()
    new = {p for p, path in configs.items() if not exists(path)}
    if "cash" in new:
        require(not exists(ROOT / "apps/cash/.state/cash/stack.env"), "Pulihkan konfigurasi Cash legacy; jangan buat secret baru.")
    for p in PROJECTS:
        if p in new:
            require(not has_resources(p) and not has_durable_state(p), f"[{p}] Resource/state existing ditemukan tetapi .env hilang; pulihkan konfigurasi asli.")
    snapshots = {p: read_private(path) for p, path in configs.items() if p not in new}
    prepared = {p: operator_config.read(configs[p]) for p in snapshots}
    missing = {p: missing_resources(p, settings) for p, settings in prepared.items()}
    changes = {p: {} for p in prepared}
    plan = allocation(cpus, memory) if new or any(missing.values()) else {}
    for p, groups in missing.items():
        if groups:
            # Only unfinished config, not a live installation with lost settings.
            require(not has_resources(p) and not has_durable_state(p), f"[{p}] Resource/state existing ditemukan; pulihkan konfigurasi asli.")
        for keys in groups:
            for key in [k for k in keys if k in prepared[p]] or [keys[0]]:
                changes[p][key] = plan[p][keys[0]]
    needs_number = set(new.intersection(BUSINESS))
    for p in BUSINESS:
        if p in prepared and not prepared[p].get("WHATSAPP_NUMBER") and (p == "order" or missing[p]):
            require(not has_resources(p) and not has_durable_state(p), f"[{p}] Pulihkan nomor WhatsApp konfigurasi asli.")
            needs_number.add(p)
    if needs_number:
        require(sys.stdin.isatty(), "Konfigurasi awal memerlukan terminal interaktif untuk nomor WhatsApp.")
        number = input("Nomor WhatsApp penjualan untuk produk baru (format 628...): ").strip()
        require(re.fullmatch(r"[1-9][0-9]{7,14}", number), "Nomor WhatsApp tidak valid.")
        for p in needs_number:
            if p in new:
                plan[p]["WHATSAPP_NUMBER"] = number
            else:
                changes[p]["WHATSAPP_NUMBER"] = number
    for p, fields in changes.items():
        prepared[p].update(fields)
    actual_limits(plan, configs, cpus, memory, prepared=prepared)
    if smtp("validate", quiet=True, check=False).returncode:
        smtp_files = [ROOT / ".env.smtp"] + [ROOT / f".env.smtp.{p}" for p in BUSINESS]
        require(not any(exists(p) for p in smtp_files) and not any(has_resources(p) for p in BUSINESS) or
                exists(ROOT / ".env.smtp") and all(exists(ROOT / f".env.smtp.{p}") for p in ("cash", "order", "booking")) and all(exists(ROOT / f".env.smtp.{p}") or (not has_resources(p) and not has_durable_state(p)) for p in ("kos", "laundry", "absen")),
                "SMTP/outbox existing tidak lengkap. Pulihkan secret asli sebelum melanjutkan.")
        smtp("config")
        smtp("validate")
    if command("docker", "network", "inspect", "proxy", quiet=True, check=False).returncode:
        command("docker", "network", "create", "proxy")
    # Recheck snapshots before writing; never overwrite secrets or existing limits.
    for p, original in snapshots.items():
        require(read_private(configs[p]) == original, f"[{p}] Konfigurasi berubah; ulangi config.")
    for p, fields in changes.items():
        if fields:
            atomic_write(configs[p], snapshots[p], fill_empty_fields(snapshots[p], fields))
            print(f"[{p}] Kolom konfigurasi kosong dilengkapi; secret tidak diubah.")
    for p in ("shared", "landing"):
        if p in new:
            private_create(configs[p], plan[p])
    scanner("config")
    for p in PRODUCTS:
        product("config", p, plan if p in new and p in BUSINESS else None)
    print("Konfigurasi platform valid. Lanjutkan: make deploy")


def current_revision(name):
    path = ROOT / "apps" / name / ".state" / name / "release.json"
    active = operator_state.active_release(operator_state.read_json(path), name)
    return active["revision"] if active else None


def deploy():
    for p, path in paths().items():
        require(exists(path), f"[{p}] Konfigurasi belum tersedia. Jalankan make config.")
    smtp("validate")
    command("docker", "network", "inspect", "proxy", quiet=True)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    active = {p: current_revision(p) for p in BUSINESS}
    require(all(v is None or v == revision for v in active.values()),
            "Ada rilis existing berbeda revisi. Gunakan make update PRODUCT=all.")
    scanner("config")
    for p in PRODUCTS:
        product("config", p)
    if scanner("verify", quiet=True, check=False).returncode:
        scanner("deploy")
    product("deploy", "landing")
    for p in BUSINESS:
        if active[p]:
            product("verify", p)
            product("admin", p)
        else:
            product("deploy", p)
    print("Deployment seluruh platform selesai. Lanjutkan: make verify")


def verify():
    scanner("verify")
    smtp("validate")
    for p in PRODUCTS:
        product("verify", p)
    smtp("verify")
    print("Verifikasi seluruh platform berhasil.")


def main():
    require(len(sys.argv) == 2 and sys.argv[1] in ("config", "deploy", "verify"), "Target tidak valid.")
    preflight()
    # One concurrent whole-platform workflow per checkout, without persisting secrets.
    with _lock() as lock:
        operator_config.lock_exclusive(lock)
        {"config": configure, "deploy": deploy, "verify": verify}[sys.argv[1]]()


@contextmanager
def _lock():
    fd = os.open(ROOT / "infra/deploy", os.O_RDONLY | os.O_DIRECTORY)
    try:
        # flock accepts a file descriptor directly.
        yield fd
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError, EOFError, KeyboardInterrupt):
        sys.exit("Operasi platform gagal. Periksa pesan di atas; jangan hapus volume atau mengganti secret existing.")
