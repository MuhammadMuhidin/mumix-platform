"""Create local development configuration without replacing existing credentials."""
import os
from pathlib import Path
import re
import secrets

root = Path(__file__).resolve().parents[1]
directory = root / ".local"
directory.mkdir(mode=0o700, exist_ok=True)
path = directory / "stack.env"
if path.exists():
    if path.is_symlink() or path.stat().st_mode & 0o077:
        raise SystemExit("Konfigurasi existing harus regular file dengan izin 0600.")
    existing = dict(line.split("=",1) for line in path.read_text().splitlines() if "=" in line and not line.startswith("#"))
    missing = [k for k in ("MINIO_ROOT_USER","MINIO_ROOT_PASSWORD","STORAGE_ACCESS_KEY","STORAGE_SECRET_KEY") if k not in existing]
    if missing or "STORAGE_BUCKET" not in existing:
        with path.open("a") as output:
            if "STORAGE_BUCKET" not in existing:
                output.write("STORAGE_BUCKET=order-menu\n")
            for key in missing:
                output.write(f"{key}={secrets.token_hex(32)}\n")
    print("Konfigurasi lokal dipertahankan.")
else:
    lines = ["APP_ORIGIN=http://localhost:3140", "ORDER_PORT=3140",
             "TRUST_PROXY_IP=no", "WHATSAPP_NUMBER=", "STORAGE_BUCKET=order-menu"]
    for key in ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD", "MINIO_ROOT_USER", "MINIO_ROOT_PASSWORD", "STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY"):
        lines.append(f"{key}={secrets.token_hex(32)}")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as output:
        output.write("\n".join(lines) + "\n")
    print("Konfigurasi lokal dibuat.")

smtp_key = directory / ".env.smtp.order"
try:
    fd = os.open(smtp_key, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
except FileExistsError:
    if (smtp_key.is_symlink() or not smtp_key.is_file() or smtp_key.stat().st_mode & 0o077 or
            not re.fullmatch(r"SMTP_OUTBOX_KEY=[a-f0-9]{64}\n", smtp_key.read_text())):
        raise SystemExit("Kunci outbox lokal tidak valid.") from None
else:
    with os.fdopen(fd, "w") as output:
        output.write(f"SMTP_OUTBOX_KEY={secrets.token_hex(32)}\n")
