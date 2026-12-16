"""Durable private state publication for native product operators.

Call under the existing product-specific exclusive lock. Do not share state paths.
"""
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import stat
import tempfile
import re
import sys


def directory(path, *, private=True, create=False, parents=False):
    """Validate without following a symlink or silently repairing existing state."""
    path = Path(path)
    try:
        info = path.lstat()
    except FileNotFoundError:
        if not create:
            return False
        try:
            path.mkdir(mode=0o700, parents=parents)
        except FileExistsError:
            # Validate a concurrent creation, including a dangling symlink.
            pass
        info = path.lstat()
    if stat.S_ISLNK(info.st_mode):
        raise ValueError(f"Direktori state tidak boleh symlink: {path}")
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid():
        raise ValueError(f"Direktori state harus berupa direktori dan milik operator: {path}")
    if private and stat.S_IMODE(info.st_mode) != 0o700:
        raise ValueError(f"Direktori state wajib privat (0700): {path}")
    if not private and info.st_mode & 0o022:
        raise ValueError(f"Direktori induk state tidak boleh ditulis grup/publik: {path}")
    return True


def product_preflight(root, product, *, environ=None):
    """Check existing paths before any build; native operators create missing state."""
    if product == "landing":
        return
    if product not in ("order", "booking", "cash", "kos", "laundry", "absen"):
        raise ValueError("Produk state tidak dikenal.")
    environ = os.environ if environ is None else environ
    state = Path(root) / "apps" / product / ".state"
    project = product
    if product == "cash":
        project = environ.get("CASH_PROJECT", "cash")
        if not re.fullmatch(r"cash(?:-(?:drill|restore)-[a-z0-9-]+)?", project):
            raise ValueError("Nama project Cash tidak valid.")
        if environ.get("CASH_STATE_ROOT"):
            state = Path(os.path.abspath(environ["CASH_STATE_ROOT"]))
    if not directory(state, private=product not in ("order", "booking", "kos", "laundry", "absen")):
        return
    state = state / project
    if not directory(state):
        return
    if product != "cash":
        directory(state / "migration-backups")
    else:
        directory(state / "backups")


@contextmanager
def exclusive_lock(path):
    """Serialize native operations on the existing lock inode; never follow symlinks."""
    try:
        fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    except OSError:
        raise SystemExit("File lock operator tidak aman atau tidak dapat dibuka.") from None
    try:
        info = os.fstat(fd)
        # Older operators may have created an idle 0644 lock; no data is stored in it.
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o022:
            raise SystemExit("File lock operator wajib reguler, milik operator, tanpa izin tulis grup/publik.")
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit("Operasi lain masih berjalan.") from None
        yield
    finally:
        os.close(fd)


def rollout_decision(action, current, pending, revision):
    """Common install/update decision; adapters own backup and recovery."""
    if action not in ("deploy", "update"):
        raise ValueError("Aksi rollout tidak valid.")
    if not current:
        if action != "deploy":
            raise SystemExit("Belum ada rilis aktif; gunakan deploy.")
        return "rollout"
    if action == "deploy" and current.get("revision") != revision:
        raise SystemExit("Rilis existing berbeda revisi; gunakan update.")
    if pending:
        if action == "deploy":
            raise SystemExit("Rollout belum selesai; lanjutkan update atau prosedur pemulihan.")
        return "rollout"
    return "verify" if current.get("revision") == revision else "rollout"


def require_admin_release(current, pending, revision):
    if not current or pending or current.get("revision") != revision:
        raise SystemExit("Gunakan checkout rilis aktif; rollout tidak boleh pending.")


def read_json(path, *, missing=None):
    """Read only private operator-owned regular JSON files; reject duplicate keys."""
    path = Path(path)
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return missing
    except OSError:
        raise ValueError("State operator tidak dapat dibaca dengan aman.") from None

    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Key state duplikat.")
            result[key] = value
        return result

    with os.fdopen(fd, "r", encoding="utf-8") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o600:
            raise ValueError("State operator wajib file reguler milik operator 0600.")
        try:
            value = json.load(stream, object_pairs_hook=unique)
        except (ValueError, UnicodeError):
            raise ValueError("Format state operator tidak valid.") from None
    if not isinstance(value, dict):
        raise ValueError("State operator harus objek JSON.")
    return value


def active_release(record, product):
    """Normalize legacy Booking's flat record and other nested records for readers."""
    if record is None:
        return None
    current = record if product in ("booking", "kos", "laundry", "absen") else record.get("current")
    if not isinstance(current, dict) or not re.fullmatch(r"[a-f0-9]{40}", str(current.get("revision", ""))):
        raise ValueError("State rilis aktif tidak valid.")
    return current


def write_text(path, content):
    path = Path(path)
    parent = path.parent.lstat()
    if not stat.S_ISDIR(parent.st_mode) or parent.st_uid != os.geteuid() or parent.st_mode & 0o022:
        raise ValueError("unsafe operator state directory")
    try:
        existing = path.lstat()
    except FileNotFoundError:
        pass
    else:
        if not stat.S_ISREG(existing.st_mode) or existing.st_uid != os.geteuid() or existing.st_mode & 0o077:
            raise ValueError("unsafe operator state file")
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                         prefix="." + path.name + "-", delete=False) as stream:
            temporary = Path(stream.name)
            os.fchmod(stream.fileno(), 0o600)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        product_preflight(Path(__file__).resolve().parents[2], sys.argv[1])
    except (OSError, ValueError) as error:
        sys.exit(f"Preflight state gagal: {error}. Periksa owner dan izin; jangan hapus state atau volume.")
