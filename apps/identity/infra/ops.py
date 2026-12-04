"""Identity operator with a private, revision-aware release record."""
import fcntl
from getpass import getpass
import hashlib
from ipaddress import ip_address
import json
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
ACTIONS = {"config", "build", "deploy", "status", "verify", "logs", "images", "restart",
           "update", "rollback", "admin", "reset-password", "reset-mfa"}
RELEASE = STATE / "release.json"
IMAGE = re.compile(r"quay\.io/keycloak/keycloak:(\d+\.\d+\.\d+)@sha256:[a-f0-9]{64}")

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
    if not stat.S_ISREG(ENV.stat().st_mode) or stat.S_IMODE(ENV.stat().st_mode) != 0o600:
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
    try:
        addresses = [ip_address(value) for value in values["IDENTITY_PROXY_TRUSTED_ADDRESSES"].split(",")]
    except ValueError:
        fail("Isi alamat IP sumber proxy yang tepat")
    if any(address.is_unspecified or address.is_multicast for address in addresses):
        fail("Alamat sumber proxy tidak valid")
    for key in ("IDENTITY_CPUS", "POSTGRES_CPUS"):
        if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", values[key]) or float(values[key]) <= 0:
            fail("CPU tidak valid")
    for key in ("IDENTITY_MEMORY", "POSTGRES_MEMORY"):
        if not re.fullmatch(r"[1-9][0-9]*[mg]", values[key]):
            fail("Memori tidak valid")
    return values

def compose(*args, image=None, extra_env=None):
    env = dict(os.environ)
    if image:
        env["IDENTITY_IMAGE"] = image
    if extra_env:
        env.update(extra_env)
    subprocess.run(["docker", "compose", "--project-name", "identity", "--env-file", str(ENV), "-f", str(ROOT / "docker-compose.yml"), *args], cwd=ROOT, env=env, check=True)

def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def release_config(values):
    return {
        "revision": output("git", "rev-parse", "HEAD"),
        "image": values["IDENTITY_IMAGE"],
        "realm": sha(ROOT / "realm/mumix-admin-realm.json"),
        "compose": sha(ROOT / "docker-compose.yml"),
        "settings": hashlib.sha256(json.dumps({
            k: v for k, v in values.items() if k != "IDENTITY_IMAGE"
        }, sort_keys=True).encode()).hexdigest(),
    }

def save_release(current, previous=None):
    path = STATE / ("release-" + secrets.token_hex(8) + ".tmp")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, "w") as stream:
            json.dump({"current": current, "previous": previous}, stream)
            stream.flush()
            os.fsync(stream.fileno())
        path.replace(RELEASE)
    finally:
        path.unlink(missing_ok=True)

def verified_backup():
    backup = Path(os.environ.get("IDENTITY_VERIFIED_BACKUP", ""))
    if not backup.is_absolute() or backup.suffix != ".gpg" or backup.is_symlink() or not backup.is_file():
        fail("Tentukan backup terenkripsi terbaru melalui IDENTITY_VERIFIED_BACKUP")
    if backup.stat().st_mode & 0o077 or time.time() - backup.stat().st_mtime > 3600:
        fail("Gunakan backup privat yang dibuat dalam satu jam terakhir")
    digest = os.environ.get("IDENTITY_VERIFIED_BACKUP_SHA256", "")
    if not secrets.compare_digest(sha(backup), digest):
        fail("Checksum backup tidak cocok dengan hasil restore drill")

def bootstrap():
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        fail("Terminal interaktif diperlukan")
    marker = STATE / "bootstrap-started"
    label = "label=com.docker.compose.project=identity"
    if RELEASE.exists() or marker.exists() or output("docker", "volume", "ls", "-q", "--filter", label):
        fail("State Identity sudah ada; gunakan prosedur recovery")
    if output("docker", "ps", "-aq", "--filter", "name=^/identity-server$"):
        fail("Server Identity sudah ada")
    subprocess.run([sys.executable, "infra/check-realm.py"], cwd=ROOT, check=True)
    password = getpass("Kata sandi bootstrap sementara (minimal 20 karakter): ")
    if not 20 <= len(password) <= 128:
        fail("Kata sandi bootstrap tidak valid")
    fd = os.open(marker, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    os.close(fd)
    compose("up", "-d", "--wait", "--pull", "never", "--no-recreate", "postgres")
    compose("run", "--rm", "--no-deps", "--pull", "never", "-T", "-e", "BOOTSTRAP_PASSWORD",
            "server", "bootstrap-admin", "user", "--username", "temporary-bootstrap",
            "--password:env", "BOOTSTRAP_PASSWORD", extra_env={"BOOTSTRAP_PASSWORD": password})
    print("Bootstrap awal dibuat. Amankan akun operator dan hapus akun sementara sebelum membuka ingress.")

def change_release(action, desired):
    if not RELEASE.is_file() or RELEASE.is_symlink() or RELEASE.stat().st_mode & 0o077:
        fail("Rilis sehat Identity tidak tercatat")
    record = json.loads(RELEASE.read_text())
    current = record["current"]
    candidate = record["previous"] if action == "rollback" else desired
    if not candidate:
        fail("Rilis sebelumnya belum tersedia")
    if output("docker", "inspect", "--format", "{{.Config.Image}}", "identity-server") != current["image"]:
        fail("Image aktif berbeda dari catatan rilis")
    for key in ("realm", "compose", "settings"):
        if desired[key] != current[key] or candidate[key] != current[key]:
            fail("Perubahan realm, Compose, atau konfigurasi memerlukan recovery terencana")
    old_version = IMAGE.fullmatch(current["image"])
    new_version = IMAGE.fullmatch(candidate["image"])
    if not old_version or not new_version or old_version.group(1) != new_version.group(1):
        fail("Perubahan versi Keycloak membutuhkan prosedur migrasi dan restore terisolasi")
    if candidate == current:
        verify()
        return
    verified_backup()
    if candidate["image"] != current["image"]:
        if action == "update":
            compose("pull", "server", image=candidate["image"])
        rollout = ("up", "-d", "--no-deps", "--pull", "never", "--wait",
                   "--wait-timeout", "300", "server")
        try:
            compose(*rollout, image=candidate["image"])
        except subprocess.CalledProcessError:
            compose(*rollout, image=current["image"])
            raise
    verify()
    save_release(candidate, current)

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
        fail("Operasi Identity tidak dikenal")
    if action == "update" and os.environ.get("IDENTITY_PROXY_APPROVAL") == "ingress-closed":
        from proxy_reconfigure import main as reconfigure
        reconfigure(automatic_backup=True)
        return
    with lock():
        if action not in {"status", "logs", "images"} and ((STATE / "proxy-reconfigure-pending.json").exists() or (STATE / "proxy-reconfigure-pending.json").is_symlink()):
            fail("Rekonfigurasi proxy terinterupsi; tutup ingress dan lakukan recovery terencana")
        values = config(create=action == "config")
        if action == "config":
            print("Konfigurasi lokal Identity tersedia.")
            return
        if not IMAGE.fullmatch(values["IDENTITY_IMAGE"]) or not re.fullmatch(r"postgres:17-bookworm@sha256:[a-f0-9]{64}", values["POSTGRES_IMAGE"]):
            fail("Gunakan image Identity dan PostgreSQL resmi yang dipin ke digest")
        if action in {"deploy", "restart", "update", "rollback", "admin", "reset-password", "reset-mfa"}:
            if os.environ.get("IDENTITY_STAGING_APPROVAL") != "isolated":
                fail("Identity hanya untuk staging terisolasi; persetujuan eksplisit diperlukan")
        if action in {"deploy", "update", "rollback"}:
            if output("git", "status", "--porcelain", "--", ".", "../../Makefile", "../../infra/deploy/product.sh"):
                fail("Commit perubahan konfigurasi rilis sebelum menjalankan operator")
            desired = release_config(values)
        if action == "build":
            compose("pull")
        elif action == "deploy":
            if RELEASE.exists() or output("docker","ps","-aq","--filter","name=^/identity-server$"):
                fail("Identity server sudah ada; deployment ulang belum diizinkan")
            compose("up","-d","--wait","--wait-timeout","300","--pull","never","--no-recreate")
            verify()
            save_release(desired)
        elif action in {"update", "rollback"}:
            change_release(action, desired)
        elif action == "admin":
            bootstrap()
        elif action in {"reset-password", "reset-mfa"}:
            verify()
            from operator_account import reset
            reset(action)
        elif action == "restart":
            if not output("docker","ps","-aq","--filter","name=^/identity-server$"):
                fail("Identity server belum tersedia")
            compose("restart", "server")
            verify(300)
        elif action in {"status","verify"}:
            if action == "verify":
                verify()
                from preflight import local_checks
                local_checks()
                from proxy_reconfigure import runtime_proxy, source_ip
                if runtime_proxy() != values["IDENTITY_PROXY_TRUSTED_ADDRESSES"]:
                    fail("Trusted proxy container berbeda dari .env")
                try:
                    npm = source_ip()
                except SystemExit:
                    if os.environ.get("VERIFY_PUBLIC") == "1":
                        fail("NPM belum terhubung ke identity_front")
                    print("SSO belum siap: NPM belum terhubung ke identity_front.")
                else:
                    if npm != runtime_proxy():
                        fail("Trusted proxy belum sesuai. Tutup ingress lalu gunakan IDENTITY_PROXY_APPROVAL=ingress-closed make update PRODUCT=identity")
                    print("OK trusted proxy NPM")
                if os.environ.get("VERIFY_PUBLIC") == "1":
                    from preflight import tls_checks, CheckError
                    try:
                        tls_checks()
                    except (CheckError, OSError, ValueError) as exc:
                        fail("Verifikasi HTTPS belum lulus: " + str(exc))
                print("Verifikasi infrastruktur saja; MFA dan SSO belum dinyatakan lulus.")
            compose("ps")
        elif action == "logs":
            compose("logs","--tail","100")
        elif action == "images":
            compose("images")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) == 2 else "")
