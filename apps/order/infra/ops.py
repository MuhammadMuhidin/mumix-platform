"""Production-only operator for the isolated Order project. Never removes volumes."""
import fcntl
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1] / "infra/deploy"))
import public_health
import operator_state
STATE = ROOT / ".state" / "order"
ENV = ROOT / ".env"
RELEASE = STATE / "release.json"
PENDING = STATE / "pending.json"
ORIGIN = "https://order.mumix.biz.id"
SECRET_KEYS = ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD",
               "MINIO_ROOT_USER", "MINIO_ROOT_PASSWORD", "STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY")
RESOURCE_KEYS = tuple(f"ORDER_{service}_{kind}" for service in ("APP", "DB", "STORAGE") for kind in ("CPUS", "MEMORY"))
RESOURCE_ALIASES = {f"{name}_{kind}": f"ORDER_{old}_{kind}" for name, old in
                    (("FRONTEND","APP"),("POSTGRES","DB"),("MINIO","STORAGE"))
                    for kind in ("CPUS","MEMORY")}
DEFAULTS = {"APP_ORIGIN": ORIGIN, "ORDER_PORT": "3140", "TRUST_PROXY_IP": "no",
            "WHATSAPP_NUMBER": "", "STORAGE_BUCKET": "order-menu",
            **dict.fromkeys(RESOURCE_KEYS, "")}
KEYS = set(DEFAULTS) | set(SECRET_KEYS)
SHA = re.compile(r"[0-9a-f]{40}")
os.chdir(ROOT)

def fail(message):
    raise SystemExit(message)

def run(*args, capture=False, stdin=None, env=None):
    result = subprocess.run(args, cwd=ROOT, text=True, input=stdin, check=True,
                            stdout=subprocess.PIPE if capture else None, env=env)
    return result.stdout.strip() if capture else None

def atomic(path, content):
    operator_state.write_text(path, content)

def config(create=False):
    if not ENV.exists() and not ENV.is_symlink():
        if not create:
            fail("Jalankan make config PRODUCT=order terlebih dahulu.")
        # A missing config with existing state must never regenerate credentials.
        if RELEASE.exists() or PENDING.exists() or run("docker", "volume", "ls", "-q", "--filter", "label=com.docker.compose.project=order", capture=True) or run("docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=order", capture=True):
            fail("State Order sudah ada; pulihkan konfigurasi asli, jangan buat secret baru.")
        values = DEFAULTS | {k: secrets.token_hex(32) for k in SECRET_KEYS}
        names = {legacy: canonical for canonical, legacy in RESOURCE_ALIASES.items()}
        atomic(ENV, "".join(f"{names.get(k,k)}={v}\n" for k, v in values.items()))
        print("Konfigurasi dibuat:", ENV)
    if ENV.is_symlink() or not ENV.is_file() or ENV.stat().st_mode & 0o077:
        fail("Konfigurasi wajib regular file 0600.")
    values = {}
    for line in ENV.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or key not in KEYS | set(RESOURCE_ALIASES) or key in values or not re.fullmatch(r"[a-zA-Z0-9:/._-]*", value):
            fail("Konfigurasi Order tidak valid/duplikat.")
        values[key] = value
    for canonical, legacy in RESOURCE_ALIASES.items():
        if canonical in values:
            if legacy in values:
                fail("Gunakan satu nama resource: " + canonical)
            values[legacy] = values.pop(canonical)
    if set(values) != KEYS or any(not re.fullmatch(r"[a-f0-9]{64}", values[k]) for k in SECRET_KEYS) or len({values[k] for k in SECRET_KEYS}) != len(SECRET_KEYS):
        fail("Konfigurasi atau secret Order tidak lengkap.")
    if values["APP_ORIGIN"] != ORIGIN or not values["ORDER_PORT"].isdigit() or not 1024 <= int(values["ORDER_PORT"]) <= 65535 or values["TRUST_PROXY_IP"] not in ("yes", "no") or values["STORAGE_BUCKET"] != "order-menu":
        fail("Origin, port atau pengaturan storage Order tidak valid.")
    missing = not re.fullmatch(r"[0-9]{8,15}", values["WHATSAPP_NUMBER"]) or any(not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", values[k]) or float(values[k]) <= 0 for k in RESOURCE_KEYS if k.endswith("CPUS")) or any(not re.fullmatch(r"[1-9][0-9]*[mg]", values[k]) for k in RESOURCE_KEYS if k.endswith("MEMORY"))
    if missing:
        fail("Isi WHATSAPP_NUMBER serta anggaran CPU/RAM di " + str(ENV) + "; ulangi config.")
    return values

def compose(revision, *args, capture=False, stdin=None):
    if not SHA.fullmatch(revision):
        fail("Revisi image tidak valid.")
    env = {k: v for k, v in os.environ.items() if k not in KEYS | set(RESOURCE_ALIASES) and not k.startswith("COMPOSE_") and k != "ORDER_REVISION"}
    env["COMPOSE_PROJECT_NAME"] = "order"
    env["COMPOSE_REMOVE_ORPHANS"] = "false"
    env["ORDER_REVISION"] = revision
    env.pop("MUMIX_SMTP_DIRECTORY", None)
    if args[:1] == ("up",) and "frontend" in args and env.get("MUMIX_SMTP_PRODUCTION_DIRECTORY") == str(ROOT.parents[1]):
        env["MUMIX_SMTP_DIRECTORY"] = env["MUMIX_SMTP_PRODUCTION_DIRECTORY"]
    build_files = ["-f", "infra/compose.build-ca.yml"] if env.get("BUILD_CA") else []
    return run("docker", "compose", "--project-name", "order", "--env-file", str(ENV),
               "-f", "docker-compose.yml", "-f", "docker-compose.prod.yml", *build_files, *args,
               capture=capture, stdin=stdin, env=env)

def preserve_data_images(volumes):
    """Keep the exact registry image currently serving each persistent volume."""
    for service, destination in (("postgres", "/var/lib/postgresql/data"), ("minio", "/data")):
        volume = f"order_{service}_data"
        if volume not in volumes:
            continue
        cid = run("docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=order",
                  "--filter", "label=com.docker.compose.service=" + service, capture=True)
        if not re.fullmatch(r"[a-f0-9]{12,64}", cid):
            fail(f"Container asal {volume} harus tersedia untuk memeriksa engine sebelum update.")
        mounts = json.loads(run("docker", "inspect", "--format", "{{json .Mounts}}", cid, capture=True))
        if not any(m.get("Type") == "volume" and m.get("Name") == volume
                   and m.get("Destination") == destination for m in mounts):
            fail("Mount data Order tidak cocok: " + service)
        image = run("docker", "inspect", "--format", "{{.Image}}", cid, capture=True)
        refs = json.loads(run("docker", "image", "inspect", "--format", "{{json .RepoDigests}}", image, capture=True))
        pinned = next((ref for ref in refs or [] if re.fullmatch(
            "cgr[.]dev/chainguard/" + service + r"@sha256:[a-f0-9]{64}", ref)), None)
        if not pinned:
            fail("Digest engine Order tidak tersedia: " + service)
        os.environ["ORDER_" + service.upper() + "_IMAGE"] = pinned

def current_revision():
    rev = run("git", "rev-parse", "HEAD", capture=True)
    if not SHA.fullmatch(rev):
        fail("Revisi Git tidak valid.")
    return rev

def expected_schema():
    return sorted(p.parent.name + ":" + hashlib.sha256(p.read_bytes()).hexdigest()
                  for p in (ROOT / "prisma/migrations").glob("*/migration.sql"))

def migration_backup(prior, expected, backup_id=None, *, preflight=False):
    context = hashlib.sha256(json.dumps([prior["schema"], expected], sort_keys=True).encode()).hexdigest()
    command = [sys.executable, str(ROOT.parents[1] / "infra/deploy/migration-backup.py"),
               "preflight" if preflight else ("verify" if backup_id else "create"), "order", context]
    if backup_id:
        command.append(backup_id)
    return subprocess.check_output([*command, "order"], text=True).strip()


def pending_update_frontend(active, pending):
    """Identify the old writer before permitting any pre-migration recovery."""
    if pending.get("action") != "update" or not SHA.fullmatch(pending.get("revision", "")):
        fail("State rollout Order bukan update yang dapat dipulihkan.")
    rev = active["revision"]
    if database_schema(rev) != active["schema"]:
        fail("Pemulihan frontend ditolak: histori migrasi berbeda dari rilis aktif.")
    cid = compose(rev, "ps", "--all", "--quiet", "frontend", capture=True)
    if not re.fullmatch(r"[a-f0-9]{12,64}", cid) or run(
            "docker", "inspect", "--format", "{{.Image}}", cid, capture=True) != active["image"]:
        fail("Pemulihan frontend ditolak: container asli rilis aktif tidak ditemukan.")
    return cid


def resume_active_frontend(active, pending):
    cid = pending_update_frontend(active, pending)
    # Once writes resume, the old pre-migration snapshot cannot protect a retry.
    # Preserve the archive itself while clearing its reference before starting.
    if "migration_backup" in pending:
        updated = {key: value for key, value in pending.items() if key != "migration_backup"}
        atomic(PENDING, json.dumps(updated) + "\n")
    # Start the same container without consulting Compose rollout or image tags.
    run("docker", "start", cid)
    deadline = time.monotonic() + 240
    while True:
        state = run("docker", "inspect", "--format", "{{.State.Status}} {{.State.Health.Status}}", cid, capture=True)
        if state == "running healthy":
            break
        if not state.startswith("running ") or time.monotonic() >= deadline:
            fail("Frontend Order lama belum sehat; periksa status dan log.")
        time.sleep(2)
    verify(active["revision"], active)


def database_schema(rev):
    sql = "SELECT migration_name||':'||checksum FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL UNION ALL SELECT 'FAILED:'||migration_name FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL ORDER BY 1"
    return compose(rev, "exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "order", "-c", sql, capture=True).splitlines()

def image_id(rev):
    return run("docker", "image", "inspect", "--format", "{{.Id}}", "order-frontend:" + rev, capture=True)

def state():
    if not RELEASE.exists():
        return {}
    if RELEASE.is_symlink() or RELEASE.stat().st_mode & 0o077:
        fail("Release state tidak aman.")
    return json.loads(RELEASE.read_text())

def verify(rev, record=None):
    for service in ("postgres", "minio", "frontend"):
        cid = compose(rev, "ps", "-q", service, capture=True)
        if not cid or run("docker", "inspect", "--format", "{{.State.Running}}", cid, capture=True) != "true":
            fail("Service tidak berjalan: " + service)
    if record:
        cid = compose(rev, "ps", "-q", "frontend", capture=True)
        if run("docker", "inspect", "--format", "{{.Image}}", cid, capture=True) != record["image"]:
            fail("Image aktif berbeda dari release.")
        if database_schema(rev) != record["schema"]:
            fail("Histori migrasi berbeda dari release.")
    compose(rev, "exec", "-T", "frontend", "/usr/bin/node", "-e",
            "fetch('http://127.0.0.1:3000/api/health/ready').then(r=>{if(!r.ok)console.error('Order readiness HTTP '+r.status);process.exit(r.ok?0:1)}).catch(()=>{console.error('Order readiness request failed');process.exit(1)})")
    if os.environ.get("VERIFY_PUBLIC", "0") == "1":
        public_health.verify("order")

def initialize_roles(rev):
    # First deploy (and a retry after successful provisioning) must not rotate roles.
    count = compose(rev, "exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1",
                    "-U", "postgres", "-d", "order", "-c",
                    "SELECT count(*) FROM pg_roles WHERE rolname IN ('order_migrator','order_control','order_tenant')",
                    capture=True)
    if count == "0":
        compose(rev, "--profile", "provision", "run", "--rm", "-T", "--no-deps", "postgres-init")
    elif count != "3":
        fail("Role PostgreSQL Order tidak lengkap; investigasi sebelum melanjutkan.")
    probe = (ROOT.parents[1] / "infra/docker/verify-postgres-roles.sh").read_text()
    compose(rev, "exec", "-T", "postgres", "sh", "-s", "--", "order-postgres", "order",
            "order_migrator", "MIGRATOR_PASSWORD", "order_control", "CONTROL_PASSWORD",
            "order_tenant", "TENANT_PASSWORD", stdin=probe)


def ensure_admin(rev):
    count = compose(rev, "exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "order", "-c", "SELECT count(*) FROM accounts WHERE role='ADMIN'", capture=True)
    if count == "1":
        print("Admin Order sudah tersedia; tidak direset.")
        return
    if count != "0":
        fail("Status admin tidak valid.")
    if not sys.stdin.isatty() and (not os.environ.get("ADMIN_USERNAME") or not os.environ.get("ADMIN_PASSWORD")):
        fail("Bootstrap noninteraktif memerlukan ADMIN_USERNAME dan ADMIN_PASSWORD.")
    username = os.environ.get("ADMIN_USERNAME") or input("Username admin Order: ")
    password = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Kata sandi admin (minimal 15 karakter): ")
    if not re.fullmatch(r"[a-z0-9][a-z0-9._@-]{2,119}", username) or not 15 <= len(password) <= 128 or username == password:
        fail("Kredensial admin tidak valid.")
    compose(rev, "--profile", "provision", "run", "--rm", "-T", "--no-deps", "migrate", "scripts/admin.mjs", username, stdin=password)

def reset_admin_password(rev):
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit("Reset memerlukan terminal interaktif.")
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            identity = input("Username Admin: ").strip().lower()
            password = getpass.getpass("Password baru (minimal 15 karakter): ")
            confirm = getpass.getpass("Ulangi password: ")
        except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
            raise SystemExit("Reset dibatalkan.") from None
    if not identity or not 15 <= len(password) <= 128 or password != confirm:
        raise SystemExit("Kredensial atau konfirmasi password tidak valid.")
    if not re.fullmatch(r"[a-z0-9][a-z0-9._@-]{2,119}", identity) or password == identity:
        fail("Kredensial admin tidak valid.")
    compose(rev, "--profile", "provision", "run", "--rm", "-T", "--no-deps", "--pull", "never",
            "migrate", "scripts/admin.mjs", identity, "reset-password", stdin=password)


def validate_initial_resume(action, rev, active, pending):
    """Allow explicit recovery only for a stopped, fully migrated initial deploy."""
    if active or action != "deploy" or pending.get("action") != "deploy" or not SHA.fullmatch(pending.get("revision", "")):
        fail("Recovery lintas revisi hanya untuk initial deploy tanpa release aktif.")
    run("git", "merge-base", "--is-ancestor", pending["revision"], rev)
    if compose(rev, "ps", "--status", "running", "-q", "frontend", capture=True):
        fail("Recovery ditolak: frontend masih berjalan.")
    if database_schema(rev) != expected_schema():
        fail("Recovery ditolak: checksum migrasi database berbeda atau belum lengkap.")

def main(action):
    global ENV
    if any(k in os.environ for k in KEYS | set(RESOURCE_ALIASES) | {"ORDER_REVISION","COMPOSE_FILE","COMPOSE_ENV_FILES","COMPOSE_PROFILES","COMPOSE_DISABLE_ENV_FILE","ORDER_POSTGRES_IMAGE","ORDER_MINIO_IMAGE"}):
        fail("Gunakan .env produk (atau stack.env lama), bukan override environment.")
    if os.environ.get("COMPOSE_PROJECT_NAME", "order") != "order":
        fail("Project harus order.")
    resume = os.environ.get("ORDER_RESUME_PENDING", "0")
    if resume not in ("0", "1") or (resume == "1" and action != "deploy"):
        fail("ORDER_RESUME_PENDING=1 hanya untuk deploy awal yang tertunda.")
    if os.environ.get("VERIFY_PUBLIC","0") not in ("0","1"):
        fail("VERIFY_PUBLIC harus 0 atau 1.")
    STATE.parent.mkdir(mode=0o700, exist_ok=True)
    if STATE.parent.is_symlink():
        fail("Direktori induk state symlink ditolak.")
    STATE.mkdir(mode=0o700, exist_ok=True)
    if STATE.is_symlink() or STATE.stat().st_mode & 0o077:
        fail("Direktori state wajib privat (0700).")
    with (STATE / "operator.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        legacy = STATE / "stack.env"
        current = ROOT / ".env"
        if (legacy.exists() or legacy.is_symlink()) and (current.exists() or current.is_symlink()):
            fail("Dua file konfigurasi produksi Order ditemukan. Pilih file asli; jangan timpa secret.")
        ENV = legacy if legacy.exists() or legacy.is_symlink() else current
        values = config(create=action in ("config","deploy"))
        rev = current_revision()
        if action in ("config", "build", "deploy", "update", "restart", "rollback"):
            model = compose(rev, "--profile", "provision", "config", "--format", "json", capture=True)
            run(sys.executable, str(ROOT.parents[1] / "infra/deploy/no-published-ports.py"), stdin=model)
        else:
            compose(rev, "--profile", "provision", "config", "--quiet")
        old = state()
        active = old.get("current")
        if PENDING.exists() and (PENDING.is_symlink() or not PENDING.is_file() or PENDING.stat().st_mode & 0o077):
            fail("Pending release state tidak aman.")
        pending = json.loads(PENDING.read_text()) if PENDING.exists() else None
        if action == "backup":
            if not active or pending:
                fail("Backup memerlukan rilis aktif tanpa rollout pending.")
            verify(active["revision"], active)
            import importlib.util
            spec = importlib.util.spec_from_file_location("business_backup", ROOT.parents[1] / "infra/deploy/business-backup.py")
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            name = module.backup("order", active, STATE)
            verify(active["revision"], active)
            module.mark_verified(STATE, name)
            print("Backup lokal Order:", name)
            return
        if action == "resources":
            if not active or pending:
                fail("Resources memerlukan rilis Order aktif tanpa rollout pending.")
            verify(active["revision"], active)
            model = compose(active["revision"], "config", "--format", "json", capture=True)
            run(sys.executable, str(ROOT.parents[1] / "infra/deploy/resources.py"), "order", stdin=model)
            verify(active["revision"], active)
            return
        if pending and active and pending["revision"] == active["revision"]:
            verify(active["revision"],active)
            PENDING.unlink()
            pending = None
        if action == "config":
            print("Konfigurasi Order valid.")
            return
        if action == "images":
            for name in ("order-frontend","order-operator"):
                run("docker", "image", "ls", name)
            return
        if action in ("status","logs"):
            compose(active["revision"] if active else rev, *({"status":("ps",),"logs":("logs","--tail=100")}[action]))
            return
        if action in ("build","deploy","update"):
            if run("git","status","--porcelain","--untracked-files=normal","--",".",capture=True):
                fail("Checkout Order harus bersih.")
            if active and not pending and active["revision"] == rev:
                verify(rev,active)
                if image_id(rev) != active["image"]:
                    fail("Tag image aktif berbeda dari release.")
                print("Revisi aktif sudah terverifikasi.")
                return
            if action == "deploy" and active:
                fail("Order sudah memiliki release; gunakan update.")
            if action == "update" and not active:
                fail("Tidak ada release aktif; gunakan deploy.")
            if resume == "1" and (not pending or active):
                fail("Tidak ada initial deploy pending yang dapat dipulihkan.")
            if pending and pending["revision"] != rev:
                if active and action == "update":
                    pending_update_frontend(active, pending)
                    run("git", "merge-base", "--is-ancestor", pending["revision"], rev)
                elif resume == "1":
                    validate_initial_resume(action, rev, active, pending)
                else:
                    fail("Rollout sebelumnya belum selesai. Untuk initial deploy dengan schema identik, gunakan ORDER_RESUME_PENDING=1; selain itu ulangi revisi pending.")
            if active and not pending:
                verify(active["revision"],active)
            if action != "build":
                volume_names = set(run("docker", "volume", "ls", "--format", "{{.Name}}", capture=True).splitlines())
                if volume_names & {"order_postgres", "order_objects"}:
                    fail("Volume Order lama ditemukan; gunakan instalasi bersih atau restore terverifikasi.")
                if active and not {"order_postgres_data", "order_minio_data"} <= volume_names:
                    fail("Volume rilis Order tidak lengkap; hentikan rollout.")
                preserve_data_images(volume_names)
            # Fail before changing the live stack if required images cannot be built.
            compose(rev,"--profile","provision","build","migrate","frontend")
            if action == "build":
                return
            run("docker","network","inspect","proxy",capture=True)
            pending_record = {"revision":rev,"action":action}
            if pending and pending["revision"] == rev and pending.get("migration_backup"):
                pending_record["migration_backup"] = pending["migration_backup"]
            atomic(PENDING,json.dumps(pending_record)+"\n")
            compose(rev,"up","-d","--wait","postgres","minio")
            if not active:
                initialize_roles(rev)
            if active:
                expected = expected_schema()
                backup_id = pending_record.get("migration_backup")
                if active["schema"] != expected and not backup_id:
                    if database_schema(rev) != active["schema"]:
                        fail("Migrasi sudah berubah tanpa backup tercatat; lakukan pemulihan terverifikasi.")
                    migration_backup(active, expected, preflight=True)
                compose(active["revision"],"stop","frontend")
                if active["schema"] != expected:
                    try:
                        pending_record["migration_backup"] = migration_backup(active, expected, backup_id)
                        atomic(PENDING,json.dumps(pending_record)+"\n")
                    except (subprocess.SubprocessError, OSError, ValueError, KeyboardInterrupt):
                        try:
                            resume_active_frontend(active, pending_record)
                        except (subprocess.SubprocessError, OSError, ValueError, SystemExit):
                            print("Frontend Order lama belum dapat dipulihkan secara aman; pending dipertahankan.",
                                  file=sys.stderr)
                        else:
                            print("Frontend Order lama kembali sehat; migrasi belum dijalankan.", file=sys.stderr)
                        raise
            compose(rev,"--profile","provision","run","--rm","-T","--no-deps","storage-init")
            # Fail closed: if migration or verification fails, do not restart an old image
            # against an unknown schema. Operator must investigate, never delete data.
            compose(rev,"--profile","provision","run","--rm","-T","--no-deps","migrate")
            schema = database_schema(rev)
            if schema != expected_schema():
                fail("Histori migrasi tidak cocok dengan checkout.")
            ensure_admin(rev)
            record = {"revision":rev,"image":image_id(rev),"schema":schema}
            try:
                compose(rev,"up","-d","--no-build","--no-deps","--wait","frontend")
                verify(rev,record)
            except (subprocess.CalledProcessError,SystemExit):
                compose(rev,"stop","frontend")
                raise
            atomic(RELEASE,json.dumps({"current":record,"previous":active if active and active["revision"]!=rev else old.get("previous")})+"\n")
            PENDING.unlink(missing_ok=True)
            print("Order release ready:",rev)
            return
        if not active:
            fail("Tidak ada release aktif.")
        rev = active["revision"]
        if pending and action in ("rollback","reset-password"):
            fail("Rollout belum selesai; ulangi rollout sebelum rollback atau reset password.")
        if action == "verify":
            verify(rev,active)
        elif action == "reset-password":
            if current_revision() != rev:
                fail("Update ke revisi checkout terlebih dahulu.")
            verify(rev, active)
            reset_admin_password(rev)
        elif action == "admin":
            ensure_admin(rev)
        elif action == "restart":
            if pending:
                resume_active_frontend(active, pending)
                return
            if database_schema(rev)!=active["schema"] or image_id(rev)!=active["image"]:
                fail("Restart ditolak: image atau schema berbeda dari release.")
            compose(rev,"restart","--no-deps","frontend")
            compose(rev,"up","-d","--no-deps","--no-build","--wait","frontend")
            verify(rev,active)
        elif action == "rollback":
            previous = old.get("previous")
            if not previous or previous["schema"] != active["schema"] or database_schema(rev)!=active["schema"] or image_id(previous["revision"])!=previous["image"]:
                fail("Rollback ditolak: image atau schema tidak kompatibel.")
            compose(previous["revision"],"up","-d","--no-deps","--no-build","--wait","frontend")
            verify(previous["revision"],previous)
            atomic(RELEASE,json.dumps({"current":previous,"previous":active})+"\n")
        else:
            fail("Aksi tidak dikenal.")

if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv)==2 else "")
    except (subprocess.SubprocessError,OSError,EOFError,ValueError,KeyError) as e:
        # Do not echo command lines containing credentials.
        fail("Operasi Order gagal ("+type(e).__name__+"). Periksa status dan log; jangan hapus volume.")
