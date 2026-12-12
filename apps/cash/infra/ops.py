"""Operasi pada satu project Compose. Jalankan dari root checkout rilis."""
from contextlib import nullcontext
import datetime
import fcntl
import getpass
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import warnings
import object_backup
from state_paths import configuration_path, state_directory

SHARED_DEPLOY = Path(__file__).resolve().parents[3] / "infra/deploy"
sys.path.insert(0, str(SHARED_DEPLOY))
import operator_state
import migration_rollout
_archive_spec = importlib.util.spec_from_file_location("archive_verify", SHARED_DEPLOY / "archive-verify.py")
archive_verify = importlib.util.module_from_spec(_archive_spec)
_archive_spec.loader.exec_module(archive_verify)

RESOURCE_ALIASES = {f"{name}_{kind}": f"{old}_{kind}" for name, old in
                    (("FRONTEND","APP"),("POSTGRES","DB"),("MINIO","STORAGE"))
                    for kind in ("CPUS","MEMORY")}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def run(args, *, check=True, **kwargs):
    if args[0] == "docker":
        kwargs["env"] = env  # Raw Docker and Compose must address the same daemon.
        if args[1:2] == ["compose"] and "up" in args and "frontend" in args and env.get("COMPOSE_PROJECT_NAME") == "cash":
            smtp_directory = str(Path(__file__).resolve().parents[3])
            if os.environ.get("MUMIX_SMTP_PRODUCTION_DIRECTORY") == smtp_directory:
                kwargs["env"] = env | {"MUMIX_SMTP_DIRECTORY": smtp_directory}
    return subprocess.run(args, check=check, **kwargs)


def output(args, **kwargs):
    return run(args, stdout=subprocess.PIPE, text=True, **kwargs).stdout.strip()


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def config(path):
    require(not path.is_symlink() and path.is_file() and path.stat().st_mode & 0o777 == 0o600,
            f"Konfigurasi {path} harus file reguler privat (0600).")
    settings = {}
    for line in path.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        name, sep, value = line.partition("=")
        require(sep and re.fullmatch("[A-Z][A-Z0-9_]*", name) and name not in settings
                and re.fullmatch(r"[A-Za-z0-9@:/._+-]*", value), "Format konfigurasi Cash tidak valid.")
        settings[name] = value
    for canonical, legacy in RESOURCE_ALIASES.items():
        if canonical in settings:
            if legacy in settings:
                # Jika keduanya ada, gunakan nilai kanonis (legacy sudah diisi manual/test)
                settings.pop(canonical)
            else:
                settings[legacy] = settings.pop(canonical)
    allowed = {
        "APP_PORT", "APP_ORIGIN", "STORAGE_BUCKET", "MINIO_ROOT_USER", "STORAGE_ACCESS_KEY",
        "WHATSAPP_NUMBER", "PROXY_NETWORK", "BACKUP_MODE", "BACKUP_LOCAL_DIR", "BACKUP_REMOTE", "BACKUP_SSH_CONFIG", "BACKUP_RECIPIENT", "STAGING_DIR", "POSTGRES_PASSWORD",
        "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD", "PUBLIC_PASSWORD",
        "MINIO_ROOT_PASSWORD", "STORAGE_SECRET_KEY", "RATE_KEY",
    } | {s + "_" + suffix for s in ("APP", "DB", "STORAGE") for suffix in ("MEMORY", "CPUS")}
    require(settings.keys() <= allowed, "Ada nama konfigurasi yang tidak dikenal.")
    passwords = [settings.get(k, "") for k in ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD",
                 "CONTROL_PASSWORD", "TENANT_PASSWORD", "PUBLIC_PASSWORD", "MINIO_ROOT_PASSWORD",
                 "STORAGE_SECRET_KEY", "RATE_KEY")]
    require(all(re.fullmatch("[a-f0-9]{64}", v) for v in passwords)
            and len(set(passwords)) == len(passwords), "Gunakan secret hex 32 byte unik per role.")
    require(settings.get("MINIO_ROOT_USER") != settings.get("STORAGE_ACCESS_KEY") and
            all(re.fullmatch("[A-Za-z0-9-]{8,32}", settings.get(k, "")) for k in
                ("MINIO_ROOT_USER", "STORAGE_ACCESS_KEY")), "Identitas storage tidak valid.")
    require(re.fullmatch("[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", settings.get("STORAGE_BUCKET", "")),
            "Bucket tidak valid.")
    require(re.fullmatch("[0-9]{1,5}", settings.get("APP_PORT", "")) and
            1024 <= int(settings["APP_PORT"]) <= 65535, "Port tidak valid.")
    for service in ("APP", "DB", "STORAGE"):
        require(re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.[0-9]+)?", settings.get(service+"_CPUS", ""))
                and float(settings[service+"_CPUS"]) > 0 and
                re.fullmatch("[1-9][0-9]*[mMgG]", settings.get(service+"_MEMORY", "")),
                "Isi anggaran CPU dan memori untuk " + service)
    require(re.fullmatch(r"(?:[1-9][0-9]{7,14})?", settings.get("WHATSAPP_NUMBER", "")), "Nomor WA salah.")
    # Accept old stack.env files without rewriting secrets; production uses the fixed Compose network.
    require(settings.get("PROXY_NETWORK", "") in ("", "proxy"),
            "PROXY_NETWORK lama memakai network khusus. Hubungkan NPM ke proxy dan hapus parameter lama sebelum rollout.")
    backup_mode(settings)
    return settings


def compose_command(project, settings):
    command = ["docker", "compose", "--env-file", "/dev/null", "-p", project,
               "-f", "docker-compose.yml", "-f", "docker-compose.runtime.yml"]
    require(settings.get("PROXY_NETWORK", "") in ("", "proxy"), "Network ingress lama tidak cocok dengan proxy.")
    if project == "cash":
        command.extend(["-f", "docker-compose.prod.yml"])
    else:
        require(not settings.get("PROXY_NETWORK"), "Network proxy hanya untuk project produksi cash.")
    return command


def dc(*args, **kwargs):
    return run(compose + list(args), **kwargs)


def validate_production_ingress():
    if project == "cash":
        model = dc("--profile", "operator", "config", "--format", "json", text=True, stdout=subprocess.PIPE).stdout
        run([sys.executable, str(Path(__file__).resolve().parents[3] / "infra/deploy/no-published-ports.py")],
            input=model, text=True)


def sql(statement):
    return dc("exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1",
              "-U", "postgres", "-d", "cash", "-c", statement, text=True,
              stdout=subprocess.PIPE).stdout.strip()


def history():
    if not sql("SELECT to_regclass('public._prisma_migrations')"):
        require(sql("SELECT count(*) FROM pg_tables WHERE schemaname='public'") == "0",
                "Schema lama tanpa histori Prisma memerlukan inspeksi.")
        return []
    require(sql("SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL") == "0",
            "Ada migrasi gagal atau belum selesai.")
    return sql("SELECT checksum||'  prisma/migrations/'||migration_name||'/migration.sql' "
               "FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL "
               "ORDER BY migration_name").splitlines()


def approved():
    files = sorted(Path("prisma/migrations").glob("*/migration.sql"))
    lines = [digest(p) + "  " + str(p) for p in files]
    require(lines and lines == Path("infra/migrations.sha256").read_text().splitlines(),
            "SQL belum cocok dengan daftar migrasi yang direview.")
    return lines


def persist(record):
    operator_state.write_text(directory / "release.json", json.dumps(record))


def tag(revision):
    require(re.fullmatch("[0-9a-f]{40}", revision), "Revisi rilis wajib SHA penuh.")
    env.update(APP_IMAGE="cash-frontend:"+revision, OPERATOR_IMAGE="cash-operator:"+revision)


def image_id(image, revision):
    result = output(["docker", "image", "inspect", "--format",
                     '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}', image])
    ident, label = result.split()
    require(label == revision, "Label image berbeda dari revisi.")
    return ident


def start_app():
    dc("up", "-d", "--no-build", "--no-deps", "--wait", "--wait-timeout", "180", "frontend")


def databases():
    dc("up", "-d", "--no-build", "--wait", "postgres", "minio")


def financial():
    # Owner-only aggregate fingerprints prevent tenant amounts from entering operational logs.
    if not sql("SELECT to_regclass('public.ledger_entries')"):
        return None
    if sql("SELECT to_regclass('public.payment_integrity')"):
        require(sql("SELECT count(*) FROM payment_integrity WHERE allocation_mismatch OR invoice_mismatch "
                    "OR ledger_mismatch OR reversal_mismatch") == "0", "Rekonsiliasi pembayaran gagal.")
    rows = sql("SELECT tenant_id,count(*),sum(CASE direction WHEN 'INCOME' THEN amount ELSE -amount END) "
               "FROM ledger_entries GROUP BY tenant_id ORDER BY tenant_id")
    return hashlib.sha256(rows.encode()).hexdigest()


def sftp(command):
    target = env.get("BACKUP_REMOTE", "")
    match = re.fullmatch(r"([\w.-]+@[\w.-]+):(/[\w./-]*)", target)
    require(match and ".." not in match[2].split("/"), "Isi BACKUP_REMOTE=user@host:/direktori.")
    require(not match[1].startswith("-"), "Host backup tidak valid.")
    ssh_options = ["-F", env["BACKUP_SSH_CONFIG"]] if env.get("BACKUP_SSH_CONFIG") else []
    run(["sftp", *ssh_options, "-oBatchMode=yes", "-oStrictHostKeyChecking=yes", "-b", "-", match[1]],
        input="cd "+match[2]+"\n"+command+"\n", text=True)


def verify_references(inventory):
    for table, prefix, flag in (("receipts", "receipts", "stored"), ("payment_proofs", "proofs", "ready")):
        if sql(f"SELECT to_regclass('public.{table}')"):
            rows = sql(f"SELECT digest || '  ' || tenant_id || '/{prefix}/' || id FROM {table} WHERE {flag}")
            require(set(rows.splitlines()) <= {value+"  "+key for key, value in inventory.items()}, "Objek yang dirujuk database hilang atau berubah.")


def workspace():
    path = Path(env.get("STAGING_DIR", ""))
    require(path.is_absolute() and path.is_dir() and path.stat().st_mode & 0o077 == 0,
            "STAGING_DIR harus direktori privat absolut pada media terenkripsi atau tmpfs.")
    return str(path)


def backup_mode(settings):
    # Preserve configured legacy off-site installations; never silently downgrade.
    mode = settings.get("BACKUP_MODE") or (
        "offsite" if any(settings.get(k) for k in ("BACKUP_REMOTE", "BACKUP_RECIPIENT", "BACKUP_SSH_CONFIG"))
        else "local"
    )
    require(mode in ("local", "offsite"), "Gunakan BACKUP_MODE=local atau offsite.")
    return mode


def local_backup_dir(restore_source=False):
    configured = env.get("BACKUP_LOCAL_DIR")
    path = Path(configured) if configured else (
        directory.parent / "cash" / "backups" if restore_source else directory / "backups"
    )
    require(path.is_absolute() and not path.is_symlink(), "Folder backup lokal wajib absolut, bukan symlink.")
    if not restore_source:
        path.mkdir(mode=0o700, parents=False, exist_ok=True)
    require(path.is_dir() and path.stat().st_mode & 0o777 == 0o700 and path.stat().st_uid == os.geteuid(),
            "Folder backup lokal harus milik operator dengan izin 0700.")
    return path


def verify_cash_archive(source):
    try:
        archive_verify.verify_archive(source, "cash", expected_bucket=env["STORAGE_BUCKET"])
    except (OSError, ValueError, KeyError, TypeError, EOFError, tarfile.TarError):
        raise SystemExit("Arsip Cash tidak valid; pemulihan atau publikasi dihentikan.") from None


def read_backup_tar(source, path):
    verify_cash_archive(source)
    with tarfile.open(source, "r:") as archive:
        require(archive.getnames() == ["database.dump", "objects.tar", "manifest.json"], "Isi backup salah.")
        for item in archive:
            require(item.isfile(), "Tipe berkas salah.")
            with (path/item.name).open("xb") as dest:
                shutil.copyfileobj(archive.extractfile(item), dest)
    manifest = json.loads((path/"manifest.json").read_text())
    require(digest(path/"database.dump") == manifest["database"] and
            digest(path/"objects.tar") == manifest["objects"] and env["STORAGE_BUCKET"] == manifest["bucket"],
            "Backup atau nama bucket tidak cocok.")
    return manifest


def archive_name(checksum, extension):
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ-")+checksum+extension


def publish_local_backup(path, destination):
    # Build privately on the destination filesystem, then publish only after
    # reading every payload back and validating the manifest.
    with tempfile.TemporaryDirectory(dir=destination) as temporary:
        temp = Path(temporary)
        archive_path = temp/"backup.tar"
        with tarfile.open(archive_path, "w") as archive:
            for name in ("database.dump", "objects.tar", "manifest.json"):
                archive.add(path/name, arcname=name, recursive=False)
        with archive_path.open("rb") as stream:
            os.fsync(stream.fileno())
        verify_cash_archive(archive_path)
        checksum = digest(archive_path)
        name = archive_name(checksum, ".tar")
        # Atomic no-overwrite publication, with file and directory durability.
        os.link(archive_path, destination/name)
        fd = os.open(destination, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        require(digest(destination/name) == checksum, "Checksum backup lokal berbeda.")
    return name


def backup(resume=True):
    mode = backup_mode(env)
    if mode == "local":
        destination = local_backup_dir()
        staging = destination
    else:
        fingerprint = env.get("BACKUP_RECIPIENT", "")
        require(re.fullmatch("[A-Fa-f0-9]{40,64}", fingerprint), "Isi fingerprint GPG penerima.")
        run(["gpg", "--batch", "--list-keys", fingerprint], stdout=subprocess.DEVNULL)
        sftp("pwd")
        staging = workspace()
    for tool in ("pg_dump", "pg_restore"):
        dc("exec", "-T", "postgres", tool, "--version", stdout=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(dir=staging) as scratch:
        path = Path(scratch)
        running = dc("ps", "--status", "running", "-q", "frontend", text=True,
                     stdout=subprocess.PIPE).stdout.strip()
        if running:
            release = record.get("current") or {
                "schema": history(),
                "image": output(["docker", "inspect", "--format", "{{.Image}}", running]),
            }
            migration_rollout.release_frontend(release, history, lambda: running, output=output)
        completed = False
        try:
            if running:
                dc("stop", "-t", "45", "frontend")
            with (path/"database.dump").open("wb") as stream:
                dc("exec", "-T", "postgres", "pg_dump", "-U", "postgres", "-Fc", "cash", stdout=stream)
            # Decode the complete dump, not just its table of contents.
            with (path/"database.dump").open("rb") as stream:
                dc("exec", "-T", "postgres", "pg_restore", "--exit-on-error", "--file=/dev/null", stdin=stream, stdout=subprocess.DEVNULL)
            inventory = object_backup.dump(dc, env["STORAGE_BUCKET"], path/"objects.tar")
            verify_references(inventory)
            manifest = dict(schema=history(), ledger=financial(), bucket=env["STORAGE_BUCKET"],
                            database=digest(path/"database.dump"), objects=digest(path/"objects.tar"))
            (path/"manifest.json").write_text(json.dumps(manifest))
            if mode == "local":
                name = publish_local_backup(path, destination)
            else:
                # Validate staged object bytes before encrypting and sending off-host.
                with (path/"objects.tar").open("rb") as payload:
                    archive_verify.verify_objects(payload)
                encrypted = path/"encrypted.gpg"
                with subprocess.Popen(["tar", "-C", scratch, "-cf", "-", "database.dump", "objects.tar", "manifest.json"],
                                      stdout=subprocess.PIPE) as tar:
                    run(["gpg", "--batch", "--trust-model", "always", "--recipient", fingerprint,
                         "--output", str(encrypted), "--encrypt"], stdin=tar.stdout)
                    require(tar.wait() == 0, "Pengarsipan gagal.")
                checksum = digest(encrypted)
                name = archive_name(checksum, ".gpg")
                sftp(f'put "{encrypted}" {name}.part\nget {name}.part "{path}/verify"')
                require(checksum == digest(path/"verify"), "Checksum off-host berbeda.")
                sftp("rename "+name+".part "+name)
            operator_state.write_text(directory/"last-backup.json", json.dumps(dict(archive=name, mode=mode)))
            completed = True
            print(json.dumps(dict(event="backup_verified", archive=name, mode=mode)), flush=True)
            return name
        finally:
            # No migration has happened here. Resume the old release on failure.
            if running and (resume or not completed):
                try:
                    cid = migration_rollout.release_frontend(
                        release, history, lambda: dc("ps", "-aq", "frontend", text=True,
                                                     stdout=subprocess.PIPE).stdout.strip(), output=output)
                    require(cid == running, "Container asli Cash berubah selama backup.")
                    migration_rollout.start_existing([cid], timeout=180, output=output, run=run)
                    check_readiness()
                except migration_rollout.ERRORS:
                    if completed:
                        raise
                    print("Frontend Cash lama belum dapat dipulihkan secara aman; periksa status dan log.",
                          file=sys.stderr)


def restore():
    require(project.startswith("cash-restore-"), "Restore memerlukan project cash-restore-* baru.")
    name = os.environ.get("ARCHIVE", "")
    require(re.fullmatch(r"[0-9]{8}T[0-9]{6}(?:[0-9]{6})?Z-[a-f0-9]{64}\.(?:gpg|tar)", name), "Pilih ARCHIVE eksplisit.")
    require(not output(["docker", "volume", "ls", "-q", "--filter", "label=com.docker.compose.project="+project])
            and not output(["docker", "ps", "-aq", "--filter", "label=com.docker.compose.project="+project])
            and not any(run(["docker", "volume", "inspect", project+"_"+suffix], check=False,
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
                        for suffix in ("minio_data", "postgres_data", "objects", "postgres", "signatures")), "Project tujuan sudah dipakai.")
    local = name.endswith(".tar")
    if local:
        source = local_backup_dir(restore_source=True)/name
        require(not source.is_symlink() and source.is_file() and source.stat().st_mode & 0o077 == 0,
                "Arsip lokal harus berkas reguler privat.")
        require(name.endswith("-"+digest(source)+".tar"), "Digest arsip lokal berbeda dari bukti backup.")
    with tempfile.TemporaryDirectory(dir=directory if local else workspace()) as scratch:
        path = Path(scratch)
        if local:
            # Copy to private staging, then verify again before consuming it.
            shutil.copyfile(source, path/"plain.tar")
            require(name.endswith("-"+digest(path/"plain.tar")+".tar"), "Digest salinan arsip lokal berbeda.")
        else:
            sftp(f'get {name} "{path}/encrypted"')
            require(name.endswith("-"+digest(path/"encrypted")+".gpg"), "Digest arsip SFTP berbeda dari bukti backup.")
            run(["gpg", "--batch", "--output", str(path/"plain.tar"), "--decrypt", str(path/"encrypted")])
        manifest = read_backup_tar(path/"plain.tar", path)
        build_release()
        run(["bash", "../../infra/scanner/manage.sh", "start-dev"])
        databases()
        dc("run", "--rm", "-T", "storage-init")
        with (path/"database.dump").open("rb") as stream:
            dc("exec", "-T", "postgres", "pg_restore", "--exit-on-error", "--single-transaction",
               "-U", "postgres", "-d", "cash", stdin=stream)
        inventory = object_backup.restore(dc, env["STORAGE_BUCKET"], path/"objects.tar")
        verify_references(inventory)
        require(history() == manifest["schema"] and financial() == manifest["ledger"], "Rekonsiliasi restore gagal.")
        print(json.dumps(dict(event="restore_verified", project=project, archive=name)))


def existing_services(current, expected, require_schema_match=False):
    """Check persistent state before Compose can create or replace it."""
    if not current:
        return False
    for suffix in ("postgres_data", "minio_data"):
        run(["docker", "volume", "inspect", project+"_"+suffix], stdout=subprocess.DEVNULL)

    # A changed storage engine or schema needs a snapshot from the old binaries.
    # When services were removed, the recorded image references survive in release.json.
    engine_changed = False
    containers = []
    for service in ("postgres", "minio"):
        wanted = dc("config", "--images", service, text=True, stdout=subprocess.PIPE).stdout.strip()
        cid = dc("ps", "-aq", service, text=True, stdout=subprocess.PIPE).stdout.strip()
        prior = (output(["docker", "inspect", "-f", "{{.Config.Image}}", cid]) if cid
                 else current.get("services", {}).get(service))
        require(prior, "Jalankan service rilis lama untuk memverifikasi image dan mengambil backup.")
        engine_changed = engine_changed or prior != wanted
        containers.append(cid)
    # A switch of storage distribution requires a separately verified logical
    # backup/restore and cutover; never open production volumes with candidate engines.
    if project == "cash" and engine_changed:
        require(False, "Image PostgreSQL/MinIO berubah. Cutover engine produksi memerlukan restore terverifikasi; volume lama tidak disentuh.")
    if require_schema_match:
        require(not engine_changed, "Image PostgreSQL atau MinIO berbeda. Update tanpa migrasi dihentikan.")
        return False
    if engine_changed or current["schema"] != expected:
        require(all(containers), "Jalankan database dan storage rilis lama sebelum upgrade.")
        run(["docker", "start", *containers], stdout=subprocess.DEVNULL)
        installed = history()
        require(installed and installed == expected[:len(installed)] and
                current["schema"] == installed[:len(current["schema"])], "Histori sumber berbeda dari rilis sehat.")
        if not engine_changed and installed == expected:
            return False  # Retry after migration succeeded and frontend readiness failed.

        backup(resume=False)
        return True
    return False


def check_project_identity():
    """Fail closed before a clean production cutover; never remove legacy resources."""
    if project != "cash":
        return
    for suffix in ("postgres", "objects"):
        require(run(["docker", "volume", "inspect", "cash_"+suffix], check=False,
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0,
                "Volume Cash lama ditemukan; lakukan clean installation atau restore terverifikasi.")
    require(not output(["docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=mumix-cash-prod"]),
            "Container project lama masih ada. Hentikan dan hapus container lama secara manual; volume tidak dihapus.")
    marker = directory / "deployment-started"
    if not record.get("current") and not marker.exists():
        require(not output(["docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=cash"])
                and not any(run(["docker", "volume", "inspect", "cash_"+suffix], check=False,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
                            for suffix in ("postgres_data", "minio_data", "postgres", "objects", "signatures")),
                "Project cash sudah memiliki resource. Periksa data lama sebelum instalasi baru; tidak ada data dihapus.")
        marker.touch(exist_ok=False)


def build_release():
    """Reuse existing release images; build missing ones on the same Docker daemon."""
    policy = os.environ.get("CASH_BUILD", "1")
    require(policy in ("0", "1"), "Gunakan CASH_BUILD=0 atau CASH_BUILD=1.")
    if policy == "1":
        build_env = {key: value for key, value in env.items()
                     if key in ("PATH", "HOME", "DOCKER_CONFIG", "XDG_RUNTIME_DIR", "SSH_AUTH_SOCK")}
        if os.environ.get("BUILD_CA"):
            build_env["BUILD_CA"] = os.environ["BUILD_CA"]
        run(["bash", "infra/build.sh"], env=build_env)


def admin_credentials():
    """Prompt only on an interactive terminal; never echo or persist credentials."""
    email = os.environ.get("ADMIN_EMAIL", "")
    password = os.environ.pop("ADMIN_PASSWORD", "")
    if not email or not password:
        require(sys.stdin.isatty(),
                "Bootstrap admin Cash memerlukan terminal interaktif atau ADMIN_EMAIL dan ADMIN_PASSWORD.")
        try:
            if not email:
                email = input("Email Admin: ").strip()
            if not password:
                with warnings.catch_warnings():
                    warnings.simplefilter("error", getpass.GetPassWarning)
                    password = getpass.getpass("Kata sandi Admin (minimal 15 karakter): ")
        except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
            sys.exit("Bootstrap admin dibatalkan. Ulangi make deploy PRODUCT=cash atau make admin PRODUCT=cash.")
    require(email and 15 <= len(password) <= 128,
            "Email Admin dan kata sandi 15–128 karakter diperlukan.")
    return email, password


def bootstrap_admin(release):
    """Use the verified operator image and the existing transactional bootstrap."""
    tag(release["revision"])
    image_id(env["OPERATOR_IMAGE"], release["revision"])
    require(history() == release["schema"], "Histori schema berbeda dari rilis sehat.")
    present = sql("SELECT CASE WHEN EXISTS (SELECT 1 FROM accounts WHERE role='ADMIN') THEN 'yes' ELSE 'no' END")
    require(present in ("yes", "no"), "Status admin Cash tidak dapat dipastikan.")
    if present == "yes":
        os.environ.pop("ADMIN_PASSWORD", None)
        print("Admin Cash sudah tersedia; bootstrap dilewati.")
        return
    email, password = admin_credentials()
    dc("run", "--rm", "-T", "--no-deps", "migrate", "node_modules/.bin/tsx",
       "scripts/admin.ts", "bootstrap", email, input=password, text=True)


def reset_admin_password(release):
    tag(release["revision"])
    image_id(env["OPERATOR_IMAGE"], release["revision"])
    require(history() == release["schema"], "Histori schema berbeda dari rilis sehat.")
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit("Reset memerlukan terminal interaktif.")
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            identity = input("Email Admin: ").strip().lower()
            password = getpass.getpass("Password baru (minimal 15 karakter): ")
            confirm = getpass.getpass("Ulangi password: ")
        except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
            raise SystemExit("Reset dibatalkan.") from None
    if not identity or not 15 <= len(password) <= 128 or password != confirm:
        raise SystemExit("Kredensial atau konfirmasi password tidak valid.")
    dc("run", "--rm", "-T", "--no-deps", "--pull", "never", "migrate", "node_modules/.bin/tsx",
       "scripts/admin.ts", "reset-password", identity, input=password, text=True)


def deploy(require_schema_match=False, create_admin=False):
    revision = output(["git", "rev-parse", "HEAD"])
    tag(revision)
    require(subprocess.run(["git","diff","--quiet","HEAD","--","infra","Dockerfile","docker-compose.yml","docker-compose.runtime.yml","docker-compose.prod.yml","prisma"]).returncode == 0, "Checkout operasional berubah.")
    if project == "cash":
        require(run(["docker", "network", "inspect", "proxy"], check=False,
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0,
                "Network proxy belum ada. Gunakan network NPM yang sudah tersedia.")
    dc("--profile", "operator", "config", "--quiet")
    validate_production_ingress()
    build_release()
    if project != "cash":
        run(["bash", "../../infra/scanner/manage.sh", "start-dev"])
    ident = image_id(env["APP_IMAGE"], revision)
    image_id(env["OPERATOR_IMAGE"], revision)
    expected = approved()
    current = record.get("current")
    if require_schema_match:
        require(current and current.get("schema") == expected,
                "Histori rilis Cash existing berbeda atau state rilis sehat tidak tersedia.")
    check_project_identity()
    backed_up = existing_services(current, expected, require_schema_match)
    if require_schema_match:
        check_data_services_running()
        require(history() == expected, "Histori database Cash berbeda. Update tanpa migrasi dihentikan.")
    else:
        databases()
        installed = history()
        require(not current or installed, "Database rilis sebelumnya kosong. Periksa volume sebelum melanjutkan.")
        require(installed == expected[:len(installed)], "Histori schema berbeda. Hentikan deployment.")
        dc("run", "--rm", "-T", "storage-init")
        if installed != expected:
            embedded = dc("run", "--rm", "-T", "--no-deps", "migrate", "cat", "infra/migrations.sha256",
                          stdout=subprocess.PIPE, text=True).stdout.strip().splitlines()
            require(embedded == expected, "Manifest operator tidak cocok.")
            if installed and not backed_up:
                backup(resume=False)
            dc("stop", "-t", "45", "frontend")
            dc("run", "--rm", "-T", "--no-deps", "migrate")
            require(history() == expected, "Histori setelah migrasi berbeda.")
    start_app()
    check_data_services_running()
    check_readiness()
    services = {service: dc("config", "--images", service, text=True, stdout=subprocess.PIPE).stdout.strip()
                for service in ("postgres", "minio")}
    release = dict(revision=revision, image=ident, schema=expected, services=services)
    if record.get("current") != release:
        persist(dict(current=release, previous=record.get("current")))
    # Persist the healthy application release even if credential entry fails.
    # A retry checks the actual database and can finish bootstrap without resetting data.
    if create_admin and project == "cash":
        bootstrap_admin(release)
    print(json.dumps(dict(event="release_ready", revision=revision)))


def check_data_services_running():
    running = dc("ps", "--status", "running", "--services", text=True, stdout=subprocess.PIPE).stdout.split()
    required = {"postgres", "minio"}
    missing = required - set(running)
    require(not missing, "Layanan existing Cash belum berjalan: " + ", ".join(sorted(missing)))


def check_readiness():
    result = dc("exec", "-T", "frontend", "node", "-e",
                "fetch('http://127.0.0.1:3000/api/health/ready', {signal: AbortSignal.timeout(10000)})"
                ".then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))", check=False)
    require(result.returncode == 0, "Cash belum siap. Periksa frontend, database dan penyimpanan.")


def status():
    dc("ps", "--all")
    logs = dc("logs", "--no-color", "--no-log-prefix", "--since", "5m", "frontend",
              text=True, stdout=subprocess.PIPE).stdout
    requests = []
    for line in logs.splitlines():
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if isinstance(item, dict) and isinstance(item.get("status"), int):
            requests.append(item)
    marker = directory/"last-backup.json"
    disk = shutil.disk_usage(directory)
    print(json.dumps(dict(event="status", requests_5m=len(requests),
                          server_errors_5m=sum(r["status"] >= 500 for r in requests),
                          denied_5m=sum(r["status"] in (403,429) for r in requests),
                          login_failures_5m=sum(r.get("event") == "login" and r["status"] >= 400 for r in requests),
                          state_disk_free_bytes=disk.free,
                          verified_backup_age_s=int(time.time()-marker.stat().st_mtime) if marker.exists() else None,
                          verified_backup_mode=json.loads(marker.read_text()).get("mode", "offsite") if marker.exists() else None)))
    check_readiness()


def active_frontend():
    last = record.get("current")
    require(last, "Belum ada rilis sehat.")
    cid = dc("ps", "-aq", "frontend", text=True, stdout=subprocess.PIPE).stdout.strip()
    require(cid and "\n" not in cid and output(["docker", "inspect", "-f", "{{.Image}}", cid]) == last["image"],
            "Container frontend berbeda dari rilis sehat. Gunakan runbook pemulihan.")
    return cid


def verify():
    check_data_services_running()
    active_frontend()
    check_readiness()
    print(project + " frontend siap (database dan penyimpanan).")


def restart():
    cid = active_frontend()
    require(history() == record["current"]["schema"], "Restart ditolak: schema berbeda dari rilis sehat.")
    dc("restart", "--no-deps", "frontend")
    migration_rollout.wait_existing([cid], timeout=180, output=output)
    verify()

def rollback():
    validate_production_ingress()
    last = record.get("current")
    require(last, "Belum ada rilis sehat.")
    cid = dc("ps", "-aq", "frontend", stdout=subprocess.PIPE, text=True).stdout.strip()
    live = output(["docker", "inspect", "-f", "{{.Image}}", cid]) if cid else None
    target = record.get("previous") if live == last["image"] else last
    require(target and history() == target["schema"], "Rollback ditolak. Schema berbeda atau target belum ada.")
    tag(target["revision"])
    require(image_id(env["APP_IMAGE"], target["revision"]) == target["image"], "Identitas image berubah.")
    start_app()
    check_data_services_running()
    check_readiness()
    if target != last:
        persist(dict(current=target, previous=last))


def initialize_config():
    """Initialize only an empty project, never reconstruct lost operator state."""
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / "ops.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit("Operasi lain masih berjalan.")
        if config_path.exists() or config_path.is_symlink():
            return
        legacy = directory / "stack.env"
        require(config_path == legacy or not (legacy.exists() or legacy.is_symlink()),
                "Konfigurasi Cash lama ditemukan; salin stack.env asli ke apps/cash/.env (0600). Secret tidak dibuat ulang.")
        require(not any((directory / name).exists() for name in
                        ("deployment-started", "release.json", "last-backup.json")),
                "State Cash existing ditemukan; pulihkan konfigurasi asli.")
        projects = [project] + (["mumix-cash-prod"] if project == "cash" else [])
        volumes = output(["docker", "volume", "ls", "--format", "{{.Name}}"]).splitlines()
        for name in projects:
            require(not any(volume.startswith(name + "_") for volume in volumes)
                    and not output(["docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=" + name]),
                    "Resource Cash existing ditemukan; pulihkan konfigurasi asli.")
        generator_env = dict(env)
        if os.environ.get("CASH_STATE_ROOT"):
            generator_env["CASH_STATE_ROOT"] = str(directory.parent)
        run(["python3", "infra/configure.py", project], env=generator_env)
        print("Konfigurasi awal dibuat. Isi CPU/memori dan konfigurasi operator, lalu ulangi perintah.")


if __name__ == "__main__":
    os.umask(0o077)
    project = os.environ.get("CASH_PROJECT", "cash")
    require(re.fullmatch(r"cash(?:-(?:drill|restore)-[a-z0-9-]+)?", project), "Nama project tidak valid.")
    directory = state_directory(project)
    config_path = configuration_path(project, directory)
    action = sys.argv[1]
    require(action != "resources" or project == "cash", "Resources hanya untuk project produksi cash.")
    # Docker queries during bootstrap use the same sanitized daemon environment as rollout.
    env = {k:v for k,v in os.environ.items() if k in ("PATH","HOME","DOCKER_CONFIG","XDG_RUNTIME_DIR","SSH_AUTH_SOCK")}
    if action in ("config", "deploy") and not (config_path.exists() or config_path.is_symlink()):
        initialize_config()
    if config_path != directory / "stack.env" and not config_path.exists() and (directory / "stack.env").exists():
        sys.exit("Salin konfigurasi Cash lama ke apps/cash/.env (0600) sebelum menjalankan operasi.")
    settings = config(config_path)
    expected_origin = "https://cash.mumix.biz.id" if project == "cash" else "http://localhost:"+settings["APP_PORT"]
    require(settings.get("APP_ORIGIN") == expected_origin or (project.startswith("cash-restore-")
            and settings.get("APP_ORIGIN") == "https://cash.mumix.biz.id"), "Origin tidak cocok dengan project.")
    # Compose shell precedence must never substitute inherited DB credentials or volume names.
    env = {k:v for k,v in os.environ.items() if k in ("PATH","HOME","DOCKER_CONFIG","XDG_RUNTIME_DIR","SSH_AUTH_SOCK")}
    env.update(settings, TRUST_PROXY_IP="yes", COMPOSE_PROJECT_NAME=project,
               SHARED_SCANNER_NETWORK="shared_scanner" if project == "cash" else "shared-dev_scanner")
    compose = compose_command(project, settings)
    record_path = directory/"release.json"
    schema_match = os.environ.get("REQUIRE_SCHEMA_MATCH", "0") or "0"
    require(schema_match == "0" or (schema_match == "1" and action == "update"),
            "REQUIRE_SCHEMA_MATCH=1 hanya untuk update stack existing.")
    if action == "config":
        if project == "cash":
            require(run(["docker", "network", "inspect", "proxy"], check=False,
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0,
                    "Network proxy belum ada. Gunakan network NPM yang sudah tersedia.")
        tag(output(["git", "rev-parse", "HEAD"]))
        dc("--profile", "operator", "config", "--quiet")
        validate_production_ingress()
        sys.exit(0)
    lock_file = nullcontext() if action == "verify" else (directory/"ops.lock").open("a")
    with lock_file as lock:
        if action not in ("status", "logs", "verify"):
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                sys.exit("Operasi lain masih berjalan.")
        record = json.loads(record_path.read_text()) if record_path.exists() else {}
        tag(record.get("current", {}).get("revision") or output(["git","rev-parse","HEAD"]))
        if action == "resources":
            require(record.get("current"), "Resources memerlukan rilis Cash aktif.")
            verify()
            model = dc("config", "--format", "json", stdout=subprocess.PIPE, text=True).stdout
            run([sys.executable, str(Path(__file__).resolve().parents[3] / "infra/deploy/resources.py"), "cash"],
                input=model, text=True, env=env)
            verify()
        elif action in ("deploy","update"):
            if action == "update":
                require(record.get("current"), "Update memerlukan rilis Cash existing; gunakan deploy untuk instalasi awal.")
            deploy(require_schema_match=schema_match == "1", create_admin=action == "deploy")
        elif action == "rollback":
            rollback()
        elif action == "restart":
            restart()
        elif action == "backup":
            backup()
        elif action == "restore":
            restore()
        elif action == "reset-password":
            require(project == "cash" and record.get("current"), "Reset memerlukan rilis Cash produksi aktif.")
            require(record["current"]["revision"] == output(["git", "rev-parse", "HEAD"]), "Update ke revisi checkout terlebih dahulu.")
            verify()
            reset_admin_password(record["current"])
        elif action == "admin":
            verify()
            bootstrap_admin(record["current"])
        elif action == "logs":
            dc("logs", "--no-color", "--tail=100")
        elif action == "status":
            status()
        elif action == "verify":
            verify()
        else:
            sys.exit("Operasi tidak dikenal.")
