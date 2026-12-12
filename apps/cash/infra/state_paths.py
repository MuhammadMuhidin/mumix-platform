"""Private, product-local operator state, with explicit recovery overrides."""
import fcntl
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infra/deploy"))
import operator_state

PRODUCT = Path(__file__).resolve().parents[1]
LEGACY_ROOT = Path("/var/lib/mumix-cash")


def state_directory(project):
    override = os.environ.get("CASH_STATE_ROOT")
    root = Path(os.path.abspath(override)) if override else PRODUCT / ".state"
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
        operator_state.directory(root, create=True, parents=True)
        operator_state.directory(directory, create=True)
        operator_state.directory(directory / "backups")
    except (OSError, ValueError) as exc:
        raise SystemExit(f"Tidak dapat mengakses state Cash: {exc}. Periksa kepemilikan dan runbook.") from None
    return directory


def configuration_path(project, directory):
    """Use one path for generator and operator, including explicit fixture roots."""
    if project == "cash" and not os.environ.get("CASH_STATE_ROOT"):
        return PRODUCT / ".env"
    return directory / "stack.env"
