"""Validate production credentials; generate only for a verified fresh installation."""
import os
import re
import secrets
from pathlib import Path
import sys

path = Path(".env")
if sys.argv[1:] not in (["--validate-only"], ["--generate-missing"]):
    raise SystemExit("Use --validate-only or --generate-missing.")
generate = sys.argv[1:] == ["--generate-missing"]
source = path.read_text()
example = dict(line.split("=", 1) for line in Path(".env.example").read_text().splitlines() if re.match(r"^[A-Z_]+=", line))
keys = [key for key in example if key.endswith("_REDIS_PASSWORD") or key.endswith("_DB_RUNTIME_PASSWORD")]
keys.extend(["MINIO_APP_PASSWORD", "POSTGRES_PASSWORD"])
required = keys + ["AUTH_DB_PASSWORD", "ORDER_DB_PASSWORD", "INVITATION_DB_PASSWORD", "MEDIA_DB_PASSWORD",
    "MINIO_ROOT_PASSWORD", "ORDER_STATUS_SYNC_TOKEN", "MEDIA_DELIVERY_TOKEN"]

def read_values():
    values = {}
    for key, value in re.findall(r"^([A-Z_]+)=(.*)$", source, re.MULTILINE):
        if key in values:
            raise SystemExit(f"Duplicate .env setting: {key}")
        values[key] = value
    return values

values = read_values()
for key in required:
    if generate and (not values.get(key) or values[key] == example[key]):
        pattern = re.compile(r"^" + key + r"=(.*)$", re.MULTILINE)
        line = key + "=" + secrets.token_hex(32)
        source = pattern.sub(line, source) if key in values else source.rstrip() + "\n" + line + "\n"
if generate and "MINIO_APP_USER" not in values:
    source = source.rstrip() + "\nMINIO_APP_USER=wedding-app\n"
values = read_values()
for key in required:
    value = values.get(key, "")
    minimum = 32 if key.endswith("_TOKEN") or key in keys else 16
    allowed = r"[A-Za-z0-9_-]+" if key.endswith("_TOKEN") else r"[A-Za-z0-9_.~-]+"
    if len(value) < minimum or (key.endswith("_TOKEN") and len(value) > 128) or value == example.get(key) or not re.fullmatch(allowed, value):
        raise SystemExit(f"Production configuration requires a strong URL-safe value: {key}")
if len({values[key] for key in required}) != len(required):
    raise SystemExit("Production passwords and service tokens must be distinct.")
if not values.get("MINIO_APP_USER"):
    raise SystemExit("Existing .env must supply MINIO_APP_USER.")
if values.get("MINIO_APP_USER") == values.get("MINIO_ROOT_USER"):
    raise SystemExit("MinIO runtime user must differ from root.")
flag = values.get("ADMIN_SSO_ENABLED", "0")
if flag not in ("0", "1"):
    raise SystemExit("ADMIN_SSO_ENABLED must be 0 or 1")
if flag == "1":
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,256}", values.get("ADMIN_SSO_CLIENT_SECRET", "")) or not re.fullmatch(r"[a-f0-9]{64}", values.get("ADMIN_SSO_STATE_KEY", "")):
        raise SystemExit("Invalid admin SSO configuration")
    if values["ADMIN_SSO_CLIENT_SECRET"] == values["ADMIN_SSO_STATE_KEY"] or any(values[k] in (values["ADMIN_SSO_CLIENT_SECRET"], values["ADMIN_SSO_STATE_KEY"]) for k in required):
        raise SystemExit("SSO credentials must be distinct")
# Compose gives exported shell variables precedence over .env.
for key in set(example) | set(required) | {"WEDDING_NODE_CPUS", "WEDDING_BACKEND_CPUS", "WEDDING_WORKER_CPUS"}:
    if key in os.environ and os.environ[key] != values.get(key, ""):
        raise SystemExit(f"Conflicting exported environment setting: {key}")
if not generate or source == path.read_text():
    sys.exit(0)
tmp = path.with_name(".env.security.tmp")
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
try:
    with os.fdopen(fd, "w") as handle:
        handle.write(source)
    os.replace(tmp, path)
finally:
    tmp.unlink(missing_ok=True)
