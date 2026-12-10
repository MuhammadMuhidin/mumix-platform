"""Host-only CI configuration; never source .env."""
from decimal import Decimal
import os
from pathlib import Path
import re
import stat
import sys

DEFAULTS = {
    "RUNNER_CPU": "1.0", "RUNNER_MEMORY": "3072m",
    "POSTGRES_CPU": "0.5", "POSTGRES_MEMORY": "512m",
    "REDIS_CPU": "0.1", "REDIS_MEMORY": "128m",
}
BOUNDS = {
    "RUNNER": ("0.5", "2.5", 3072, 6144),
    "POSTGRES": ("0.25", "1", 512, 1024),
    "REDIS": ("0.1", "0.5", 128, 512),
}
PAT = re.compile(r"github_pat_[A-Za-z0-9_]{10,240}")
ENV_PATH = Path(__file__).resolve().with_name(".env")


class ConfigError(ValueError):
    pass


def totals(values):
    return (sum(Decimal(values[k]) for k in DEFAULTS if k.endswith("_CPU")),
            sum(int(values[k][:-1]) for k in DEFAULTS if k.endswith("_MEMORY")))


def resources(values):
    result = {}
    for service, (min_cpu, max_cpu, min_mem, max_mem) in BOUNDS.items():
        ck, mk = service + "_CPU", service + "_MEMORY"
        cpu, mem = values.get(ck, DEFAULTS[ck]), values.get(mk, DEFAULTS[mk])
        if not re.fullmatch(r"[0-9]{1,2}(?:\.[0-9]{1,2})?", cpu):
            raise ConfigError(f"{ck}: gunakan angka desimal, misalnya 1.0.")
        if not re.fullmatch(r"[0-9]{1,5}m", mem):
            raise ConfigError(f"{mk}: gunakan MiB dengan akhiran m, misalnya 4096m.")
        cpu_number, mem_number = Decimal(cpu), int(mem[:-1])
        if not Decimal(min_cpu) <= cpu_number <= Decimal(max_cpu):
            raise ConfigError(f"{ck}: batas {min_cpu} - {max_cpu} vCPU.")
        if not min_mem <= mem_number <= max_mem:
            raise ConfigError(f"{mk}: batas {min_mem} - {max_mem}m.")
        result[ck] = format(cpu_number.normalize(), "f")
        result[mk] = f"{mem_number}m"
    cpu_total, memory_total = totals(result)
    if cpu_total > Decimal("3") or memory_total > 7680:
        raise ConfigError("Total CI maksimal 3 vCPU dan 7680 MiB.")
    return result


def read_config(path=ENV_PATH):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                    or stat.S_IMODE(info.st_mode) != 0o600 or info.st_nlink != 1):
                raise ConfigError(".env wajib file reguler milik operator, mode 0600, tanpa link.")
            raw = stream.read(4097)
    except OSError:
        raise ConfigError("Buat infra/runner/.env dengan GITHUB_PAT dan chmod 600.") from None
    if len(raw) > 4096:
        raise ConfigError(".env terlalu besar.")
    try:
        lines = raw.decode("ascii").splitlines()
    except UnicodeError:
        raise ConfigError("Format .env tidak valid.") from None
    values = {}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or key not in (*DEFAULTS, "GITHUB_PAT") or key in values:
            raise ConfigError(".env: key tidak dikenal, duplikat, atau format tidak valid.")
        values[key] = value
    pat = values.get("GITHUB_PAT", "")
    if not PAT.fullmatch(pat):
        raise ConfigError("GITHUB_PAT bukan fine-grained PAT yang valid.")
    return {"GITHUB_PAT": pat, **resources(values)}


def show(values):
    for service in BOUNDS:
        print(f"{service}: {values[service + '_CPU']} vCPU / {values[service + '_MEMORY'][:-1]} MiB")
    cpu, memory = totals(values)
    print(f"Total CI: {cpu} vCPU / {memory} MiB (tanpa swap tambahan)")


def check_host(values, meminfo=Path("/proc/meminfo"), cpus=None):
    cpu, memory = totals(values)
    if cpus is None:
        cpus = len(os.sched_getaffinity(0))
    if cpu > max(0, cpus - 1):
        raise ConfigError("CPU CI melebihi kapasitas host dengan cadangan 1 vCPU.")
    match = re.search(r"^MemAvailable:\s+(\d+)\s+kB$", meminfo.read_text(), re.M)
    if not match or int(match[1]) < (memory + 1024) * 1024:
        raise ConfigError("RAM host tersedia kurang dari total limit CI + cadangan 1024 MiB.")


def main():
    try:
        mode = sys.argv[1] if len(sys.argv) == 2 else ""
        if mode == "values":
            values = read_config()
            print(" ".join(values[k] for k in DEFAULTS))
        elif mode == "show":
            show(read_config())
        elif mode == "check-host":
            values = resources(os.environ)
            check_host(values)
            show(values)
        else:
            raise ConfigError("Gunakan values, show, atau check-host.")
    except (ConfigError, OSError) as error:
        print(f"Runner config: {error if isinstance(error, ConfigError) else 'Gagal membaca kapasitas host.'}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
