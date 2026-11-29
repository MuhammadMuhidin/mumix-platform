"""Buat konfigurasi awal sekali. Operator mengisi kapasitas dan tujuan backup."""
import os
from pathlib import Path
import re
import secrets
import sys

project = sys.argv[1] if len(sys.argv) == 2 else "cash"
if not re.fullmatch(r"cash(?:-(?:drill|restore)-[a-z0-9-]+)?", project):
    sys.exit("Nama project tidak valid.")
os.umask(0o077)
directory = Path(os.environ.get("CASH_STATE_ROOT", "/var/lib/mumix-cash")) / project
directory.mkdir(mode=0o700, parents=True, exist_ok=True)
path = Path(__file__).resolve().parents[1] / ".env" if project == "cash" else directory / "stack.env"
legacy = directory / "stack.env"
if project == "cash" and (legacy.exists() or legacy.is_symlink()):
    sys.exit("Konfigurasi Cash lama ditemukan. Salin stack.env asli ke apps/cash/.env (0600); jangan buat secret baru.")
settings = {key: secrets.token_hex(32) for key in
            ("POSTGRES_PASSWORD","MIGRATOR_PASSWORD","CONTROL_PASSWORD","TENANT_PASSWORD",
             "PUBLIC_PASSWORD","MINIO_ROOT_PASSWORD","STORAGE_SECRET_KEY","RATE_KEY")}
settings.update(MINIO_ROOT_USER="root-"+secrets.token_hex(8), STORAGE_ACCESS_KEY="cash-"+secrets.token_hex(8),
                STORAGE_BUCKET="cash-private", APP_PORT="3130",
                APP_ORIGIN="https://cash.mumix.biz.id" if project == "cash" else "http://localhost:3130",
                WHATSAPP_NUMBER="", BACKUP_REMOTE="", BACKUP_RECIPIENT="", BACKUP_SSH_CONFIG="", STAGING_DIR="")
for service in ("APP", "DB", "SCANNER", "STORAGE"):
    for measure in ("CPUS", "MEMORY"):
        settings[service+"_"+measure] = ""
with path.open("x") as stream:
    stream.writelines(f"{key}={value}\n" for key, value in settings.items())
print(path)
