"""Initialize and validate private, data-only scanner resource configuration."""
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from decimal import Decimal

ROOT = Path(__file__).resolve().parent
KEYS = ("SHARED_SCANNER_CPUS", "SHARED_SCANNER_MEMORY")


def initialize(path, template):
    if not path.exists() and not path.is_symlink():
        # Exclusive creation: never overwrite a concurrent or existing file.
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as stream:
            stream.write(template.read_text())


def read_limits(path):
    if path.is_symlink() or not path.is_file() or stat.S_IMODE(path.stat().st_mode) != 0o600:
        raise ValueError("Konfigurasi scanner wajib regular file 0600; jalankan make scanner-config.")
    values = {}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or key not in KEYS or key in values:
            raise ValueError("Konfigurasi scanner tidak valid/duplikat.")
        values[key] = value
    if set(values) != set(KEYS):
        raise ValueError("Isi SHARED_SCANNER_CPUS dan SHARED_SCANNER_MEMORY.")
    cpu, ram = (values[key] for key in KEYS)
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", cpu) or not re.fullmatch(r"[1-9][0-9]*[mg]", ram):
        raise ValueError("Gunakan CPU positif (mis. 1.5) dan RAM (mis. 3g atau 3072m).")
    cpu = Decimal(cpu)
    memory = int(ram[:-1]) * (1024**3 if ram[-1] == "g" else 1024**2)
    if cpu < Decimal("0.01") or cpu * 10**9 != int(cpu * 10**9) or memory < 6 * 1024**2:
        raise ValueError("Limit CPU/RAM tidak valid.")
    return cpu, memory


def validate(path, capacity):
    cpu, memory = read_limits(path)
    if cpu > capacity[0] or memory > capacity[1]:
        raise ValueError("Limit scanner melebihi kapasitas Docker daemon.")
    return cpu, memory


def main():
    path = ROOT / ".env"
    if sys.argv[1:] == ["init"]:
        initialize(path, ROOT / ".env.example")
    elif sys.argv[1:] != ["validate"]:
        raise ValueError("Gunakan init atau validate.")
    cpus, memory = subprocess.check_output(
        ["docker", "info", "--format", "{{.NCPU}} {{.MemTotal}}"], text=True
    ).split()
    validate(path, (Decimal(cpus), int(memory)))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, ArithmeticError, subprocess.CalledProcessError) as exc:
        sys.exit("Konfigurasi scanner gagal: " + str(exc))
