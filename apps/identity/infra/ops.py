"""Staging-only Identity operator. Never replace or recreate existing state implicitly."""
import fcntl
import os
import re
import secrets
import stat
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
STATE = ROOT / ".state"
ACTIONS = {"config", "build", "deploy", "status", "verify", "logs", "images", "restart"}

def fail(message):
    raise SystemExit(message)

def lock():
    STATE.mkdir(mode=0o700, exist_ok=True)
    if STATE.is_symlink() or not STATE.is_dir() or STATE.stat().st_mode & 0o077:
        fail("State Identity harus privat")
    fd = os.open(STATE / "operator.lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    handle = os.fdopen(fd, "w")
    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    return handle

def output(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()

def config(create=False):
    if any(key.startswith("COMPOSE_") for key in os.environ):
        fail("Override Compose ditolak")
    if ENV.is_symlink():
        fail("Symlink .env ditolak")
    if not ENV.exists():
        if not create:
            fail("Jalankan make config PRODUCT=identity")
        label = "label=com.docker.compose.project=identity"
        if output("docker","volume","ls","-q","--filter",label) or output("docker","ps","-aq","--filter",label):
            fail("State Identity sudah ada; pulihkan konfigurasi asli")
        for name in ("identity-server", "identity-postgres"):
            if output("docker","ps","-aq","--filter","name=^/"+name+"$"):
                fail("Container Identity sudah ada; pulihkan konfigurasi asli")
        data = (ROOT / ".env.example").read_text().replace("IDENTITY_DB_PASSWORD=\n", "IDENTITY_DB_PASSWORD=" + secrets.token_hex(32) + "\n")
        fd = os.open(ENV, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as stream:
            stream.write(data)
    if not stat.S_ISREG(ENV.stat().st_mode) or ENV.stat().st_mode & 0o077:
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
    if values["IDENTITY_HOSTNAME"] != "https://auth.mumix.biz.id" or values["IDENTITY_PORT"] != "3160":
        fail("Origin/port Identity tidak sesuai")
    for key in ("IDENTITY_CPUS", "POSTGRES_CPUS"):
        if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", values[key]) or float(values[key]) <= 0:
            fail("CPU tidak valid")
    for key in ("IDENTITY_MEMORY", "POSTGRES_MEMORY"):
        if not re.fullmatch(r"[1-9][0-9]*[mg]", values[key]):
            fail("Memori tidak valid")
    return values

def compose(*args):
    subprocess.run(["docker", "compose", "--project-name", "identity", "--env-file", str(ENV), "-f", str(ROOT / "docker-compose.yml"), *args], cwd=ROOT, check=True)

def verify(wait=0):
    deadline = time.monotonic() + wait
    while True:
        states = [output("docker", "inspect", "--format", "{{.State.Health.Status}}", name) for name in ("identity-server","identity-postgres")]
        if states == ["healthy", "healthy"]:
            return
        if time.monotonic() >= deadline:
            fail("Identity belum healthy")
        time.sleep(3)

def main(action):
    if action not in ACTIONS:
        fail("Operasi belum tersedia; update/rollback/reset memerlukan recovery drill dan review")
    with lock():
        values = config(create=action == "config")
        if action == "config":
            print("Konfigurasi lokal tersedia; isi digest Keycloak sebelum build.")
            return
        if action in {"build", "deploy", "restart"} and not all(re.fullmatch(r"[^\s]+@sha256:[a-f0-9]{64}", values[key]) for key in ("IDENTITY_IMAGE","POSTGRES_IMAGE")):
            fail("Image harus dipin ke digest yang telah diverifikasi")
        if action in {"deploy", "restart"} and os.environ.get("IDENTITY_STAGING_APPROVAL") != "isolated":
            fail("Identity hanya untuk staging terisolasi; persetujuan eksplisit diperlukan")
        if action == "build":
            compose("pull")
        elif action == "deploy":
            if output("docker","ps","-aq","--filter","name=^/identity-server$"):
                fail("Identity server sudah ada; deployment ulang belum diizinkan")
            compose("up","-d","--wait","--wait-timeout","300","--pull","never","--no-recreate")
        elif action == "restart":
            if not output("docker","ps","-aq","--filter","name=^/identity-server$"):
                fail("Identity server belum tersedia")
            compose("restart", "server")
            verify(300)
        elif action in {"status","verify"}:
            if action == "verify":
                verify()
            compose("ps")
        elif action == "logs":
            compose("logs","--tail","100")
        elif action == "images":
            compose("images")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) == 2 else "")
