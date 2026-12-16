"""Shared fail-closed production configuration primitives."""
import fcntl
import math
import re


def read(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o777 != 0o600:
        raise SystemExit(f"Konfigurasi wajib file reguler privat 0600: {path}")
    settings = {}
    for line in path.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if (not sep or key in settings or not re.fullmatch(r"[A-Z][A-Z0-9_]*", key)
                or not re.fullmatch(r"[A-Za-z0-9@:/._+-]*", value)):
            raise SystemExit("Format konfigurasi tidak valid atau duplikat.")
        settings[key] = value
    return settings


def normalize_resources(settings, aliases):
    """Translate canonical input to existing Compose names without rewriting secrets.
    Empty legacy placeholders are supported; conflicting populated values fail closed.
    """
    for canonical, legacy in aliases.items():
        if canonical not in settings:
            continue
        value = settings.pop(canonical)
        old = settings.get(legacy, "")
        if value and old and value != old:
            raise SystemExit(f"Konfigurasi resource bertentangan: {canonical} dan {legacy}.")
        settings[legacy] = value or old


def valid_cpu(value):
    return bool(re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", value)) and math.isfinite(float(value)) and float(value) > 0


def valid_memory(value):
    return bool(re.fullmatch(r"[1-9][0-9]*[mMgG]", value))


def lock_exclusive(lock):
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit("Operasi lain masih berjalan.") from None
