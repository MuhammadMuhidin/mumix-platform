"""Durable private state publication for native product operators.

Call under the existing product-specific exclusive lock. Do not share state paths.
"""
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
    if product not in ("wedding", "order", "booking", "cash"):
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
    if not directory(state, private=product not in ("order", "booking")):
        return
    if product != "wedding":
        state = state / project
        if not directory(state):
            return
    if product != "cash":
        directory(state / "migration-backups")
    else:
        directory(state / "backups")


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
