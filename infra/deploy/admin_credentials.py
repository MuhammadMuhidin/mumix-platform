"""Common host-side admin credential input; never pass passwords in argv or Compose env."""
import getpass
import os
import re
import sys
import warnings

MIN_PASSWORD = 15
MAX_PASSWORD = 128
EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")


def _terminal():
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit("Operasi ini memerlukan terminal interaktif.")


def _validate(identity, password, validate, *, email_required):
    identity = identity.strip().lower()
    if (not identity or not MIN_PASSWORD <= len(password) <= MAX_PASSWORD
            or (email_required and not EMAIL.fullmatch(identity))
            or not validate(identity, password)):
        raise SystemExit("Kredensial admin tidak valid.")
    return identity, password


def _prompt(identity, *, reset):
    _terminal()
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            if not identity:
                identity = input("Email/username Admin: " if reset else "Email Admin: ")
            password = getpass.getpass(
                "Password baru (minimal 15 karakter): " if reset else "Kata sandi Admin (minimal 15 karakter): ")
            confirm = getpass.getpass("Ulangi password: ")
        except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
            raise SystemExit("Operasi admin dibatalkan.") from None
    if password != confirm:
        raise SystemExit("Konfirmasi password tidak cocok.")
    return identity, password


def read_bootstrap(*, validate, allow_legacy_username=True):
    email = os.environ.get("ADMIN_EMAIL", "").strip()
    legacy = os.environ.get("ADMIN_USERNAME", "").strip() if allow_legacy_username else ""
    password = os.environ.pop("ADMIN_PASSWORD", "")
    if email and legacy and email.lower() != legacy.lower():
        raise SystemExit("ADMIN_EMAIL dan ADMIN_USERNAME berbeda.")
    identity = email or legacy
    # Preserve automated bootstrap fixtures and existing operator integrations.
    if identity and password:
        return _validate(identity, password, validate, email_required=not bool(legacy))
    if password:
        raise SystemExit("Bootstrap noninteraktif memerlukan identitas admin dan password.")
    identity, password = _prompt(identity, reset=False)
    return _validate(identity, password, validate, email_required=not bool(legacy))


def read_reset(*, validate, allow_legacy_username=True):
    # Reset must never reuse inherited credentials.
    os.environ.pop("ADMIN_PASSWORD", None)
    identity, password = _prompt("", reset=True)
    return _validate(identity, password, validate, email_required=not allow_legacy_username)
