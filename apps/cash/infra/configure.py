"""Buat konfigurasi awal sekali. Operator mengisi kapasitas dan tujuan backup."""
import os
import re
import secrets
import sys
from pathlib import Path
from state_paths import configuration_path, state_directory
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infra/deploy"))
import operator_config

project = sys.argv[1] if len(sys.argv) == 2 else "cash"
if not re.fullmatch(r"cash(?:-(?:drill|restore)-[a-z0-9-]+)?", project):
    sys.exit("Nama project tidak valid.")
os.umask(0o077)
directory = state_directory(project)
path = configuration_path(project, directory)
legacy = directory / "stack.env"
if path != legacy and (legacy.exists() or legacy.is_symlink()):
    sys.exit("Konfigurasi Cash lama ditemukan. Salin stack.env asli ke apps/cash/.env (0600); jangan buat secret baru.")
settings = {key: secrets.token_hex(32) for key in
            ("POSTGRES_PASSWORD","MIGRATOR_PASSWORD","CONTROL_PASSWORD","TENANT_PASSWORD",
             "PUBLIC_PASSWORD","MINIO_ROOT_PASSWORD","STORAGE_SECRET_KEY","RATE_KEY")}
settings.update(MINIO_ROOT_USER="root-"+secrets.token_hex(8), STORAGE_ACCESS_KEY="cash-"+secrets.token_hex(8),
                STORAGE_BUCKET="cash-private", APP_PORT="3130",
                APP_ORIGIN="https://cash.mumix.biz.id" if project == "cash" else "http://localhost:3130",
                WHATSAPP_NUMBER="", BACKUP_MODE="local", BACKUP_LOCAL_DIR="", BACKUP_REMOTE="", BACKUP_RECIPIENT="", BACKUP_SSH_CONFIG="", STAGING_DIR="")
# Instalasi tiga-perintah memakai nama resource kanonis saja. Tanpa rencana
# bootstrap, pertahankan placeholder legacy untuk workflow fixture lama.
canonical_to_legacy = {
    "FRONTEND": "APP",
    "POSTGRES": "DB",
    "MINIO": "STORAGE",
}
for canonical, legacy_name in canonical_to_legacy.items():
    for measure in ("CPUS", "MEMORY"):
        settings[f"{canonical}_{measure}"] = ""
        settings[f"{legacy_name}_{measure}"] = ""
if project == "cash":
    operator_config.fill_bootstrap("cash", settings, {
        f"{canonical}_{kind}": f"{legacy}_{kind}"
        for canonical, legacy in canonical_to_legacy.items()
        for kind in ("CPUS", "MEMORY")
    })
    if os.environ.get("MUMIX_BOOTSTRAP_PLAN"):
        for legacy in canonical_to_legacy.values():
            for kind in ("CPUS", "MEMORY"):
                settings.pop(f"{legacy}_{kind}")
with path.open("x") as stream:
    stream.writelines(f"{key}={value}\n" for key, value in settings.items())
print(path)
