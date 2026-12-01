"""Private authenticated archive primitives. No production Docker operations."""
import contextlib
import hashlib
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import tarfile
import tempfile
from pathlib import Path

PRODUCTS = {"wedding", "cash", "order", "booking"}
NAME = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}")
SHA = re.compile(r"[0-9a-f]{64}")


def private_dir(path: Path) -> Path:
    path = Path(path)
    path.mkdir(mode=0o700, parents=False, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.geteuid():
        raise ValueError("Backup directory must be private and owned by operator")
    return path


def private_file(path: Path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.geteuid() or info.st_nlink != 1:
        raise ValueError("Backup file must be private, regular and owned by operator")


def key_setup(path: Path):
    private_dir(path.parent)
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        private_file(path)
    else:
        with os.fdopen(fd, "w") as stream:
            stream.write(secrets.token_hex(32) + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        sync_dir(path.parent)
    private_file(path)
    if not SHA.fullmatch(path.read_text().strip()):
        raise ValueError("Invalid backup key")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def require_space(path, required):
    if required < 0 or shutil.disk_usage(path).free < required:
        raise OSError("Insufficient backup disk capacity")


def crypt(key, src, dst, decrypt=False):
    private_file(key)
    if not SHA.fullmatch(key.read_text().strip()):
        raise ValueError("Invalid backup key")
    # Explicit empty homedir: do not inherit user options or use shared agent cache.
    # Keep the agent socket path short even if the archive directory is deeply nested.
    # This temporary homedir contains no archive payload and is owned by the operator.
    with tempfile.TemporaryDirectory(dir="/tmp", prefix="mumix-gpg-") as home:
        args = ["gpg", "--no-options", "--homedir", home, "--batch", "--no-tty",
                "--pinentry-mode", "loopback", "--no-symkey-cache",
                "--passphrase-file", str(key), "--output", str(dst)]
        if decrypt:
            args += ["--decrypt", str(src)]
        else:
            args += ["--cipher-algo", "AES256", "--compress-algo", "none",
                     "--symmetric", str(src)]
        try:
            subprocess.run(args, check=True, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=7200)
        finally:
            # Kill only this isolated homedir's agent before removing its sockets.
            subprocess.run(["gpgconf", "--homedir", home, "--kill", "gpg-agent"],
                           check=True, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=30)
    dst.chmod(0o600)


def validate_manifest(manifest, product):
    if not isinstance(manifest, dict) or set(manifest) != {"version", "product", "metadata", "files"}:
        raise ValueError("Invalid backup manifest")
    if manifest["version"] != 1 or product not in PRODUCTS or manifest["product"] != product:
        raise ValueError("Wrong backup product or format")
    if not isinstance(manifest["metadata"], dict) or not isinstance(manifest["files"], dict) or not manifest["files"]:
        raise ValueError("Invalid backup metadata")
    for name, row in manifest["files"].items():
        if not NAME.fullmatch(name) or name == "manifest.json" or not isinstance(row, dict) or set(row) != {"size", "sha256"}:
            raise ValueError("Invalid backup member")
        if type(row["size"]) is not int or row["size"] < 0 or not isinstance(row["sha256"], str) or not SHA.fullmatch(row["sha256"]):
            raise ValueError("Invalid backup member checksum")


def unpack(plain, target, product):
    private_dir(target)
    if any(target.iterdir()):
        raise ValueError("Restore target must be empty")
    with tarfile.open(plain, "r:") as tar:
        members = tar.getmembers()
        names = [m.name for m in members]
        if len(names) != len(set(names)) or any(not m.isfile() or not NAME.fullmatch(m.name) for m in members):
            raise ValueError("Unsafe archive members")
        header = tar.getmember("manifest.json")
        if header.size > 16 * 1024 * 1024:
            raise ValueError("Manifest too large")
        with tar.extractfile(header) as stream:
            manifest = json.load(stream)
        validate_manifest(manifest, product)
        if set(names) != set(manifest["files"]) | {"manifest.json"}:
            raise ValueError("Archive inventory mismatch")
        require_space(target, sum(row["size"] for row in manifest["files"].values()))
        for name, row in manifest["files"].items():
            member = tar.getmember(name)
            if member.size != row["size"]:
                raise ValueError("Backup member size mismatch")
            dst = target / name
            with tar.extractfile(member) as src, os.fdopen(os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as out:
                shutil.copyfileobj(src, out, 1024 * 1024)
            if digest(dst) != row["sha256"]:
                raise ValueError("Backup member checksum mismatch")
        return manifest


@contextlib.contextmanager
def open_verified(archive, key, workspace, product):
    private_dir(workspace)
    private_file(archive)
    match = re.fullmatch(r"[0-9a-f]{64}\.gpg", archive.name)
    if not match or digest(archive) != archive.stem:
        raise ValueError("Encrypted archive checksum mismatch")
    require_space(workspace, archive.stat().st_size * 2)
    with tempfile.TemporaryDirectory(dir=workspace, prefix=".verify-") as tmp:
        work = Path(tmp)
        plain = work / "archive.tar"
        crypt(key, archive, plain, decrypt=True)
        target = work / "payload"
        manifest = unpack(plain, target, product)
        yield target, manifest


def publish(product, payload, metadata, key, destination, workspace=None):
    """Caller owns product lock and consistent snapshot. No retention here."""
    private_dir(destination)
    private_dir(payload)
    files = {}
    for path in sorted(payload.iterdir()):
        private_file(path)
        files[path.name] = {"size": path.stat().st_size, "sha256": digest(path)}
    manifest = {"version": 1, "product": product, "metadata": metadata, "files": files}
    validate_manifest(manifest, product)
    workspace = private_dir(workspace if workspace is not None else destination)
    size = sum(row["size"] for row in files.values())
    require_space(workspace, size * 4 + 32 * 1024 * 1024)
    require_space(destination, size * 2 + 32 * 1024 * 1024)
    with tempfile.TemporaryDirectory(dir=workspace, prefix=".publish-") as tmp, tempfile.TemporaryDirectory(dir=destination, prefix=".cipher-") as ciphertext:
        work = Path(tmp)
        header = work / "manifest.json"
        header.write_text(json.dumps(manifest, sort_keys=True, separators=(",", ":")))
        header.chmod(0o600)
        plain = work / "archive.tar"
        with tarfile.open(plain, "w") as tar:
            tar.add(header, arcname="manifest.json", recursive=False)
            for name in files:
                tar.add(payload / name, arcname=name, recursive=False)
        plain.chmod(0o600)
        encrypted = Path(ciphertext) / "encrypted"
        crypt(key, plain, encrypted)
        candidate = Path(ciphertext) / (digest(encrypted) + ".gpg")
        encrypted.rename(candidate)
        # Read every payload back and authenticate before publishing.
        with open_verified(candidate, key, work, product) as (_, actual):
            if actual != manifest:
                raise ValueError("Verified manifest differs")
        with candidate.open("rb") as stream:
            os.fsync(stream.fileno())
        final = destination / candidate.name
        # No overwrite even if a target unexpectedly exists.
        os.link(candidate, final, follow_symlinks=False)
        candidate.unlink()
        sync_dir(destination)
        private_file(final)
        return final
