"""Publish verified local DB/object archives on the destination filesystem."""
from datetime import datetime, timezone
import hashlib
import importlib.util
import os
from pathlib import Path
import stat
import tarfile
import tempfile

_spec = importlib.util.spec_from_file_location("archive_verify", Path(__file__).with_name("archive-verify.py"))
archive_verify = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(archive_verify)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def publish(source, destination, product, *, expected_bucket=None):
    """One no-overwrite publication protocol; native manifest formats stay readable."""
    source, destination = Path(source), Path(destination)
    info = destination.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o022:
        raise ValueError("unsafe archive destination")
    with tempfile.TemporaryDirectory(dir=destination, prefix=".archive-") as folder:
        staged = Path(folder) / "backup.tar"
        fd = os.open(staged, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as stream:
            with tarfile.open(fileobj=stream, mode="w") as archive:
                for name in ("database.dump", "objects.tar", "manifest.json"):
                    item = source / name
                    if not stat.S_ISREG(item.lstat().st_mode):
                        raise ValueError("unsafe archive input")
                    archive.add(item, arcname=name, recursive=False)
            stream.flush()
            os.fsync(stream.fileno())
        archive_verify.verify_archive(staged, product, expected_bucket=expected_bucket)
        checksum = digest(staged)
        name = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ-") + checksum + ".tar"
        final = destination / name
        os.link(staged, final)
        fd = os.open(destination, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        if digest(final) != checksum:
            raise ValueError("published archive checksum mismatch")
        return name
