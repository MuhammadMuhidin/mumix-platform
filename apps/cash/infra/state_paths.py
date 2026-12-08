"""Private, product-local operator state, with explicit recovery overrides."""
import fcntl
import os
from pathlib import Path

PRODUCT = Path(__file__).resolve().parents[1]
LEGACY_ROOT = Path("/var/lib/mumix-cash")


def state_directory(project):
    override = os.environ.get("CASH_STATE_ROOT")
    root = Path(override).resolve() if override else PRODUCT / ".state"
    directory = root / project
    try:
        if not override:
            old = LEGACY_ROOT / project
            try:
                entries = list(old.iterdir())
            except FileNotFoundError:
                entries = []
            if any(entry.name != "ops.lock" for entry in entries):
                raise SystemExit(
                    f"State Cash lama ditemukan di {old}. Hentikan operasi lain dan pindahkan "
                    f"state asli ke {directory} sesuai runbook; jangan reset volume."
                )
            # An empty legacy directory or idle lock from config is not a release.
            if entries:
                with (old / "ops.lock").open("rb") as lock:
                    try:
                        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    except BlockingIOError:
                        raise SystemExit("Operasi Cash lama masih berjalan.") from None
        for path in (root, directory):
            if path.is_symlink():
                raise SystemExit(f"Direktori state tidak boleh symlink: {path}")
            path.mkdir(mode=0o700, parents=True, exist_ok=True)
            if path.stat().st_mode & 0o777 != 0o700:
                raise SystemExit(f"Direktori state wajib privat (0700): {path}")
    except OSError as exc:
        raise SystemExit(f"Tidak dapat mengakses state Cash: {exc}. Periksa kepemilikan dan runbook.") from None
    return directory


def configuration_path(project, directory):
    """Use one path for generator and operator, including explicit fixture roots."""
    if project == "cash" and not os.environ.get("CASH_STATE_ROOT"):
        return PRODUCT / ".env"
    return directory / "stack.env"
