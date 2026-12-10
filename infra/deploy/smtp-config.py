#!/usr/bin/env python3
"""Prepare and verify the central Gmail SMTP configuration; never print secrets."""
import getpass
import os
from pathlib import Path
import re
import smtplib
import ssl
import stat
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / ".env.smtp"
FIXED = {
    "SMTP_HOST": "smtp.gmail.com",
    "SMTP_PORT": "587",
    "SMTP_SECURE": "false",
    "SMTP_REQUIRE_TLS": "true",
    "SMTP_USER": "cs.mumix@gmail.com",
    "SMTP_FROM_EMAIL": "cs.mumix@gmail.com",
}

def load():
    fd = os.open(CONFIG, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "r", encoding="utf-8") as source:
        meta = os.fstat(source.fileno())
        if not stat.S_ISREG(meta.st_mode) or stat.S_IMODE(meta.st_mode) != 0o600 or meta.st_uid != os.geteuid():
            raise ValueError("file permission")
        values = {}
        for line in source:
            key, sep, value = line.rstrip("\n").partition("=")
            if not sep or key in values:
                raise ValueError("invalid configuration")
            values[key] = value
    if set(values) != set(FIXED) | {"SMTP_PASSWORD"} or any(values[k] != v for k, v in FIXED.items()):
        raise ValueError("invalid configuration")
    if not re.fullmatch(r"[A-Za-z0-9]{16}", values["SMTP_PASSWORD"]):
        raise ValueError("invalid App Password")
    return values

def configure():
    if not sys.stdin.isatty():
        raise ValueError("interactive terminal required")
    if os.path.lexists(CONFIG):
        load()
        if input("Konfigurasi sudah ada. Ganti App Password? [y/N] ").strip().lower() != "y":
            print("Konfigurasi tidak diubah.")
            return
    password = getpass.getpass("Google App Password (16 karakter): ").replace(" ", "")
    if not re.fullmatch(r"[A-Za-z0-9]{16}", password):
        raise ValueError("invalid App Password")
    fd, temporary = tempfile.mkstemp(prefix=".env.smtp.", dir=ROOT)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as target:
            for key, value in {**FIXED, "SMTP_PASSWORD": password}.items():
                target.write(f"{key}={value}\n")
            target.flush()
            os.fsync(target.fileno())
        os.replace(temporary, CONFIG)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    print("Konfigurasi SMTP tersimpan dengan mode 0600.")

def verify():
    values = load()
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    with smtplib.SMTP(values["SMTP_HOST"], int(values["SMTP_PORT"]), timeout=15) as smtp:
        smtp.ehlo()
        smtp.starttls(context=context)
        smtp.ehlo()
        smtp.login(values["SMTP_USER"], values["SMTP_PASSWORD"])
    print("TLS dan autentikasi Gmail SMTP dari host berhasil. Belum menguji koneksi container atau delivery email.")

def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("config", "verify"):
        return 2
    try:
        (configure if sys.argv[1] == "config" else verify)()
    except (OSError, ValueError, smtplib.SMTPException, EOFError, KeyboardInterrupt):
        print("SMTP gagal. Periksa izin file, App Password, dan konektivitas. Detail sensitif tidak ditampilkan.", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
