"""Encrypt an explicitly selected, verified local backup to an operator-provided mount."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tarfile
import tempfile

spec = importlib.util.spec_from_file_location("archive_verify", Path(__file__).with_name("archive-verify.py"))
archive_verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive_verify)
NAME = re.compile(r"([0-9]{8}T[0-9]{6}(?:[0-9]{6})?Z)-([a-f0-9]{64})\.tar")
FPR = re.compile(r"[A-Fa-f0-9]{40}|[A-Fa-f0-9]{64}")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def private(path, directory=False):
    info = path.lstat()
    check = stat.S_ISDIR if directory else stat.S_ISREG
    if not path.is_absolute() or not check(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("unsafe path")
    return info


def encryption_args(recipient, source, target):
    if not FPR.fullmatch(recipient):
        raise ValueError("explicit full GPG key fingerprint required")
    return ["gpg", "--no-options", "--batch", "--no-tty", "--trust-model", "always",
            "--no-encrypt-to", "--recipient", recipient, "--output", str(target),
            "--encrypt", "--", str(source)]


def export(product, source, destination, recipient):
    if product not in ("cash", "order", "booking", "kos", "laundry", "absen"):
        raise ValueError("unsupported product")
    src = private(source)
    dest = private(destination, directory=True)
    match = NAME.fullmatch(source.name)
    if not match or src.st_dev == dest.st_dev:
        raise ValueError("select named backup and separate destination filesystem")
    if digest(source) != match[2]:
        raise ValueError("source checksum mismatch")
    archive_verify.verify_archive(source, product)
    if not FPR.fullmatch(recipient):
        raise ValueError("explicit full GPG key fingerprint required")
    # Output never includes keyring information, secrets, or plaintext.
    keys = subprocess.run(["gpg", "--no-options", "--batch", "--with-colons", "--fingerprint",
                           "--list-keys", recipient], check=True, capture_output=True, text=True, timeout=30)
    fingerprints = [line.split(":")[9].upper() for line in keys.stdout.splitlines()
                    if line.startswith("fpr:") and len(line.split(":")) > 9]
    if recipient.upper() not in fingerprints:
        raise ValueError("recipient fingerprint mismatch")
    with tempfile.TemporaryDirectory(prefix=".mumix-export-", dir=destination) as temp:
        target = Path(temp) / "encrypted.gpg"
        subprocess.run(encryption_args(recipient, source, target), check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=1800)
        target.chmod(0o600)
        if target.stat().st_size == 0 or digest(source) != match[2]:
            raise ValueError("empty output or source changed")
        with target.open("rb") as stream:
            os.fsync(stream.fileno())
        checksum = digest(target)
        name = product + "-" + match[1] + "-" + checksum + ".gpg"
        published = destination / name
        os.link(target, published)
        fd = os.open(destination, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        if digest(published) != checksum:
            raise ValueError("encrypted copy checksum mismatch")
    return {"product":product,"status":"PASS","archive":name,"source_sha256":match[2],
            "encrypted_sha256":checksum,
            "scope":"encrypted copy on separate filesystem; geographic offsite and decryption/restore not verified"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", choices=("cash","order","booking","kos","laundry","absen"))
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--destination", required=True, type=Path)
    parser.add_argument("--recipient", required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(export(args.product,args.archive,args.destination,args.recipient)))
    except (OSError,ValueError,TypeError,KeyError,tarfile.TarError,subprocess.SubprocessError):
        print(json.dumps({"product":args.product,"status":"FAIL","reason":"export refused or failed; check private paths, mount, key and archive"}))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
