"""Prepare new credentials without rotating existing production values."""
import os
import re
import secrets
from pathlib import Path
import sys

path = Path(".env")
validate_only = sys.argv[1:] == ["--validate-only"]
source = path.read_text()
example = dict(line.split("=", 1) for line in Path(".env.example").read_text().splitlines() if re.match(r"^[A-Z_]+=", line))
keys = [key for key in example if key.endswith("_REDIS_PASSWORD") or key.endswith("_DB_RUNTIME_PASSWORD")]
keys.extend(["MINIO_APP_PASSWORD", "POSTGRES_PASSWORD"])
for key in keys:
    pattern = re.compile(r"^" + key + r"=(.*)$", re.MULTILINE)
    match = pattern.search(source)
    if not match or match.group(1) == example[key]:
        if validate_only:
            raise SystemExit(f"Existing .env must supply {key} for a schema-preserving update.")
        line = key + "=" + secrets.token_hex(32)
        source = pattern.sub(line, source) if match else source.rstrip() + "\n" + line + "\n"
if not re.search(r"^MINIO_APP_USER=", source, re.MULTILINE):
    if validate_only:
        raise SystemExit("Existing .env must supply MINIO_APP_USER for a schema-preserving update.")
    source = source.rstrip() + "\nMINIO_APP_USER=wedding-app\n"
values = dict(re.findall(r"^([A-Z_]+)=(.*)$", source, re.MULTILINE))
required = keys + ["AUTH_DB_PASSWORD", "ORDER_DB_PASSWORD", "INVITATION_DB_PASSWORD", "MEDIA_DB_PASSWORD",
    "MINIO_ROOT_PASSWORD", "ORDER_STATUS_SYNC_TOKEN", "MEDIA_DELIVERY_TOKEN"]
for key in required:
    value = values.get(key, "")
    minimum = 32 if key.endswith("_TOKEN") or key in keys else 16
    allowed = r"[A-Za-z0-9_-]+" if key.endswith("_TOKEN") else r"[A-Za-z0-9_.~-]+"
    if len(value) < minimum or (key.endswith("_TOKEN") and len(value) > 128) or value == example.get(key) or not re.fullmatch(allowed, value):
        raise SystemExit(f"Production configuration requires a strong URL-safe value: {key}")
if len({values[key] for key in required}) != len(required):
    raise SystemExit("Production passwords and service tokens must be distinct.")
if values.get("MINIO_APP_USER") == values.get("MINIO_ROOT_USER"):
    raise SystemExit("MinIO runtime user must differ from root.")
if validate_only:
    sys.exit(0)
tmp = path.with_name(".env.security.tmp")
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
try:
    with os.fdopen(fd, "w") as handle:
        handle.write(source)
    os.replace(tmp, path)
finally:
    tmp.unlink(missing_ok=True)
