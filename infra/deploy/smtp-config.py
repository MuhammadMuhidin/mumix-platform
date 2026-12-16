#!/usr/bin/env python3
"""Prepare and verify the central Gmail SMTP configuration; never print secrets."""
from base64 import b64encode
import fcntl
import getpass
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import secrets
import smtplib
import ssl
import stat
import subprocess
import sys
import tempfile
import warnings

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / ".env.smtp"
RUNTIMES = {
    "order": ("order-frontend", "/usr/bin/node"),
    "booking": ("booking-frontend", "/usr/local/bin/node"),
    "cash": ("cash-frontend", "/usr/local/bin/node"),
    "kos": ("kos-frontend", "/usr/local/bin/node"),
    "laundry": ("laundry-frontend", "/usr/local/bin/node"),
    "absen": ("absen-frontend", "/usr/local/bin/node"),
}
FIXED = {
    "SMTP_HOST": "smtp.gmail.com",
    "SMTP_PORT": "587",
    "SMTP_SECURE": "false",
    "SMTP_REQUIRE_TLS": "true",
    "SMTP_USER": "cs.mumix@gmail.com",
    "SMTP_FROM_EMAIL": "cs.mumix@gmail.com",
}

def read_private(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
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
    return values

def load():
    values = read_private(CONFIG)
    if set(values) != set(FIXED) | {"SMTP_PASSWORD"} or any(values[k] != v for k, v in FIXED.items()):
        raise ValueError("invalid configuration")
    if not re.fullmatch(r"[A-Za-z0-9]{16}", values["SMTP_PASSWORD"]):
        raise ValueError("invalid App Password")
    return values

def write_private(path, values):
    fd, temporary = tempfile.mkstemp(prefix=".env.smtp.", dir=ROOT)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as target:
            for key, value in values.items():
                target.write(f"{key}={value}\n")
            target.flush()
            os.fsync(target.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

def outbox_files():
    return [ROOT / f".env.smtp.{product}" for product in RUNTIMES]

def validate_outbox_keys(files=None):
    keys = {}
    for path in outbox_files() if files is None else files:
        values = read_private(path)
        key = values.get("SMTP_OUTBOX_KEY", "")
        if set(values) != {"SMTP_OUTBOX_KEY"} or not re.fullmatch(r"[a-f0-9]{64}", key) or key in keys.values():
            raise ValueError("invalid or reused outbox key")
        keys[path.suffix[1:]] = key
    return keys

def configure():
    if not sys.stdin.isatty():
        raise ValueError("interactive terminal required")
    directory = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX | fcntl.LOCK_NB)
        existing = load() if os.path.lexists(CONFIG) else None
        files = outbox_files()
        has_keys = any(os.path.lexists(path) for path in files)
        missing = [path for path in files if not os.path.lexists(path)]
        if has_keys:
            validate_outbox_keys([path for path in files if path not in missing])
            for path in missing:
                product = path.suffix[1:]
                if product not in ("kos", "laundry", "absen"):
                    raise ValueError("restore existing outbox key")
                state = ROOT / "apps" / product / ".state" / product
                if any(os.path.lexists(state / name) for name in ("release.json", "pending.json")) or subprocess.check_output(["docker", "ps", "-aq", "--filter", "label=com.docker.compose.project="+product]).strip() or subprocess.check_output(["docker", "volume", "ls", "-q", "--filter", "label=com.docker.compose.project="+product]).strip():
                    raise ValueError("restore existing outbox key")
        elif existing is not None and input("Belum ada file kunci outbox. Inisialisasi untuk instalasi baru? [y/N] ").strip().lower() != "y":
            print("Konfigurasi dipertahankan. Pulihkan kunci yang ada sebelum rollout.")
            return
        if existing is None or input("Konfigurasi sudah ada. Ganti App Password? [y/N] ").strip().lower() == "y":
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                password = getpass.getpass("Google App Password (16 karakter): ").replace(" ", "")
            if not re.fullmatch(r"[A-Za-z0-9]{16}", password):
                raise ValueError("invalid App Password")
            write_private(CONFIG, {**FIXED, "SMTP_PASSWORD": password})
        if missing:
            created = []
            try:
                for path in missing:
                    write_private(path, {"SMTP_OUTBOX_KEY": secrets.token_hex(32)})
                    created.append(path)
            except (OSError, KeyboardInterrupt):
                for path in created:
                    path.unlink()
                raise
        os.fsync(directory)
    finally:
        os.close(directory)
    print("Konfigurasi SMTP dan kunci outbox tiap produk tersimpan dengan mode 0600.")

def verify_host(values):
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    with smtplib.SMTP(values["SMTP_HOST"], int(values["SMTP_PORT"]), timeout=15) as smtp:
        smtp.ehlo()
        smtp.starttls(context=context)
        smtp.ehlo()
        smtp.login(values["SMTP_USER"], values["SMTP_PASSWORD"])
    print("TLS dan autentikasi Gmail SMTP dari host berhasil. Gunakan PRODUCT untuk memeriksa container.")

def verify_runtime(product, recipient, values):
    expected = values | {"SMTP_OUTBOX_KEY": validate_outbox_keys()[product]}
    expected_hash = sha256(json.dumps(list(expected.values()), separators=(",", ":")).encode()).hexdigest()
    container, node = RUNTIMES[product]
    # Use the same transport options as the worker. Script and recipient travel via stdin.
    shared = ROOT / "packages/shared-smtp/index.mjs"
    module_url = "data:text/javascript;base64," + b64encode(shared.read_bytes()).decode("ascii")
    script = f"""
import nodemailer from 'nodemailer';
import {{ createHash }} from 'node:crypto';
const {{ createMailer }} = await import({json.dumps(module_url)});
const values = {json.dumps(list(expected))}.map(name => process.env[name]);
if (createHash('sha256').update(JSON.stringify(values)).digest('hex') !== {json.dumps(expected_hash)}) process.exit(1);
const mailer = createMailer(nodemailer.createTransport, process.env, {json.dumps(product)});
try {{
  const recipient = {json.dumps(recipient)};
  if (recipient) {{
    await mailer.send({{
      to: recipient,
      subject: 'Uji pengiriman SMTP Mumix',
      text: 'Pesan ini dikirim untuk memeriksa pengiriman email Mumix dari container aplikasi.',
      html: '<p>Pesan ini dikirim untuk memeriksa pengiriman email Mumix dari container aplikasi.</p>',
    }});
  }} else {{
    await mailer.verify();
  }}
}} finally {{
  mailer.close();
}}
"""
    # Preserve only the success/failure code because SMTP errors may echo secrets.
    subprocess.run(["docker", "exec", "-i", container, node, "--input-type=module"],
                   input=script, text=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   check=True, timeout=75)
    if recipient:
        print(f"{product}: server email menerima pesan uji. Periksa inbox dan folder spam tujuan.")
    else:
        print(f"{product}: TLS dan autentikasi Gmail SMTP dari container berhasil.")

def verify():
    product = os.environ.get("PRODUCT", "")
    recipient = os.environ.get("SMTP_TEST_TO", "")
    values = load()
    if not product and not recipient:
        verify_host(values)
    elif product in RUNTIMES:
        verify_runtime(product, recipient, values)
    else:
        raise ValueError("invalid product")

def validate():
    load()
    validate_outbox_keys()

def main():
    commands = {"config": configure, "verify": verify, "validate": validate}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        return 2
    try:
        commands[sys.argv[1]]()
    except (OSError, ValueError, smtplib.SMTPException, subprocess.SubprocessError,
            getpass.GetPassWarning, EOFError, KeyboardInterrupt):
        print("SMTP gagal. Periksa produk, izin file 0600, App Password, kunci outbox, dan konektivitas.", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
