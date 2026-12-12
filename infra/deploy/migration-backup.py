"""Private, streaming PostgreSQL pre-migration archives for production updates.

Archive decoding and SHA-256 verification are not a restore drill. This protects
database schema/data only; object storage and engine cutover use separate procedures.
"""
import errno
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import uuid

ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = {"wedding": ("wedding_admin", 4), "order": ("postgres", 1),
            "booking": ("postgres", 1)}
NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,62}")
ID = re.compile(r"[0-9a-f]{32}")


class BackupError(ValueError):
    """Diagnostic safe to display on the operator terminal."""


def private_dir(path):
    path.mkdir(mode=0o700, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise BackupError(f"Direktori {path.name} harus privat dan milik operator.")


def private_file(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise BackupError(f"File {path.name} harus privat dan milik operator.")


def digest(path):
    private_file(path)
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def directory(product):
    state = ROOT / "apps" / product / ".state"
    if product == "wedding":
        private_dir(state)
    else:
        # Existing Order may have a 0755 parent; the product state itself is 0700.
        info = state.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
            raise BackupError("Direktori induk .state harus milik operator dan tanpa izin tulis grup/publik.")
        state = state / product
        private_dir(state)
    root = state / "migration-backups"
    private_dir(root)
    return root


def container(product):
    data = json.loads(subprocess.check_output(
        ["docker", "inspect", "--type", "container", product + "-postgres"]))
    if len(data) != 1:
        raise BackupError("Container PostgreSQL tidak unik.")
    item = data[0]
    labels = item["Config"]["Labels"]
    if (not item["State"]["Running"] or
            labels.get("com.docker.compose.project") != product or
            labels.get("com.docker.compose.service") != "postgres" or
            not re.fullmatch(r"[a-f0-9]{64}", item["Id"])):
        raise BackupError("Identitas PostgreSQL tidak cocok.")
    return item["Id"]


def verify(root, backup_id, context, databases):
    if not ID.fullmatch(backup_id):
        raise BackupError("ID backup tidak valid.")
    folder = root / backup_id
    if not folder.is_dir():
        raise BackupError("Backup migrasi tidak ditemukan.")
    private_dir(folder)
    manifest = folder / "manifest.json"
    private_file(manifest)
    data = json.loads(manifest.read_text())
    if data.get("context") != context or set(data.get("archives", {})) != set(databases):
        raise BackupError("Backup tidak cocok dengan migrasi.")
    for db in databases:
        if digest(folder / (db + ".dump")) != data["archives"][db]:
            raise BackupError("Checksum backup berbeda.")
    return backup_id


def postgres_tool(cid, tool, *args, **io):
    command = ["docker", "exec"]
    if "stdin" in io:
        command.append("-i")
    try:
        subprocess.run([*command, cid, tool, *args], check=True, **io)
    except subprocess.CalledProcessError as error:
        raise BackupError(f"{tool} gagal di container PostgreSQL (exit {error.returncode}).") from None


def preflight(root, product):
    cid = container(product)
    with tempfile.TemporaryFile(dir=root):
        pass
    for tool in ("pg_dump", "pg_restore"):
        postgres_tool(cid, tool, "--version", stdout=subprocess.DEVNULL)


def create(root, product, context, databases):
    cid = container(product)
    user = PRODUCTS[product][0]
    backup_id = uuid.uuid4().hex
    work = Path(tempfile.mkdtemp(prefix=".partial-", dir=root))
    try:
        archives = {}
        for db in databases:
            path = work / (db + ".dump")
            with path.open("xb") as stream:
                postgres_tool(cid, "pg_dump", "--no-password", "-U", user, "-d", db, "-Fc",
                              stdout=stream)
                stream.flush()
                os.fsync(stream.fileno())
            if path.stat().st_size == 0:
                raise BackupError("Arsip database kosong.")
            # Decode all archive data, not just the table of contents.
            with path.open("rb") as stream:
                postgres_tool(cid, "pg_restore", "--exit-on-error", "--file=/dev/null", stdin=stream)
            archives[db] = digest(path)
        with (work / "manifest.json").open("x") as stream:
            json.dump({"context": context, "archives": archives}, stream, sort_keys=True)
            stream.flush()
            os.fsync(stream.fileno())
        sync_dir(work)
        os.rename(work, root / backup_id)
        sync_dir(root)
        return verify(root, backup_id, context, databases)
    finally:
        if work.exists():
            shutil.rmtree(work)


def main():
    os.umask(0o077)
    action, product, context, *args = sys.argv[1:]
    if action not in ("preflight", "create", "verify") or product not in PRODUCTS:
        raise BackupError("Operasi backup tidak valid.")
    backup_id = args.pop(0) if action == "verify" else None
    if (not re.fullmatch(r"[a-f0-9]{64}", context) or len(args) != PRODUCTS[product][1]
            or len(set(args)) != len(args) or any(not NAME.fullmatch(db) for db in args)
            or (product != "wedding" and args != [product])):
        raise BackupError("Parameter backup tidak valid.")
    root = directory(product)
    if action == "preflight":
        preflight(root, product)
    else:
        print(create(root, product, context, args) if action == "create" else
              verify(root, backup_id, context, args))


if __name__ == "__main__":
    try:
        main()
    except BackupError as error:
        raise SystemExit(f"Backup migrasi dihentikan. {error}") from None
    except OSError as error:
        code = errno.errorcode.get(error.errno, type(error).__name__)
        raise SystemExit(f"Backup migrasi dihentikan. Operasi filesystem atau Docker gagal ({code}).") from None
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"Backup migrasi dihentikan. Pemeriksaan container PostgreSQL gagal (exit {error.returncode}).") from None
    except (ValueError, KeyError, TypeError):
        raise SystemExit("Backup migrasi dihentikan. Metadata container atau arsip tidak valid.") from None
