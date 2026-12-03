"""Initial isolated Identity operator; no public ingress or product cutover."""
import os
import re
import secrets
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
ACTIONS = {"config", "build", "deploy", "status", "verify", "logs", "images", "restart"}
def fail(message):
    raise SystemExit(message)

def config():
    if not ENV.exists():
        if ENV.is_symlink():
            fail("Symlink .env ditolak")
        data = (ROOT / ".env.example").read_text().replace("IDENTITY_DB_PASSWORD=\n", "IDENTITY_DB_PASSWORD=" + secrets.token_hex(32) + "\n")
        fd = os.open(ENV, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as stream:
            stream.write(data)
    if ENV.is_symlink() or not stat.S_ISREG(ENV.stat().st_mode) or ENV.stat().st_mode & 0o077:
        fail(".env harus file privat 0600")
    values = {}
    for line in ENV.read_text().splitlines():
        key, sep, value = line.partition("=")
        if not sep or not re.fullmatch("[A-Z_]+", key) or key in values or not value or key in os.environ:
            fail("Konfigurasi kosong, duplikat, atau override shell")
        values[key] = value
    if not re.fullmatch("[0-9a-f]{64}", values.get("IDENTITY_DB_PASSWORD", "")):
        fail("Password database tidak valid")
    if set(values) != {line.split("=")[0] for line in (ROOT / ".env.example").read_text().splitlines()}:
        fail("Set konfigurasi tidak sesuai template")
    if any(key.startswith("COMPOSE_") for key in os.environ):
        fail("Override Compose ditolak")
    return values

def compose(*args):
    subprocess.run(["docker", "compose", "--project-name", "identity", "--env-file", str(ENV), "-f", str(ROOT / "docker-compose.yml"), *args], cwd=ROOT, check=True)

def main(action):
    if action not in ACTIONS:
        fail("Operasi belum tersedia; jangan melakukan upgrade/rollback tanpa backup dan review")
    values = config()
    if action == "config":
        print("Konfigurasi lokal tersedia; isi digest Keycloak sebelum build.")
        return
    if action in {"build", "deploy", "restart"} and not all(re.fullmatch(r"[^\s]+@sha256:[a-f0-9]{64}", values[key]) for key in ("IDENTITY_IMAGE","POSTGRES_IMAGE")):
        fail("Image harus dipin ke digest yang telah diverifikasi")
    if action in {"deploy", "restart"}:
        # No public deployment in the foundation PR. Only an explicitly approved isolated staging run.
        if os.environ.get("IDENTITY_STAGING_APPROVAL") != "isolated":
            fail("Identity foundation hanya untuk staging terisolasi; set IDENTITY_STAGING_APPROVAL=isolated setelah review")
    if action == "build":
        compose("pull")
    elif action == "deploy":
        compose("up", "-d", "--wait", "--wait-timeout", "300", "--pull", "never")
    elif action == "restart":
        compose("restart", "server")
        compose("up", "-d", "--wait", "--wait-timeout", "300", "--no-recreate", "--pull", "never")
    elif action in {"status", "verify"}:
        if action == "verify":
            subprocess.run(["docker", "inspect", "--format", "{{.State.Health.Status}}", "identity-server"], check=True, stdout=subprocess.PIPE, text=True)
            for name in ("identity-server", "identity-postgres"):
                state = subprocess.check_output(["docker", "inspect", "--format", "{{.State.Health.Status}}", name], text=True).strip()
                if state != "healthy":
                    fail(name + " belum healthy")
        compose("ps")
    elif action == "logs":
        compose("logs", "--tail", "100")
    elif action == "images":
        compose("images")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) == 2 else "")
