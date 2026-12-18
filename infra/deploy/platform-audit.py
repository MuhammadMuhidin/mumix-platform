"""Read-only audit of existing release and PostgreSQL migration-backup records.

Do not use this as a restore test. No Docker mutations or secret reads.
"""
import argparse
import hashlib
import importlib.util
import tarfile
import json
import os
from pathlib import Path
import re
import stat
import time

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("archive_verify", Path(__file__).with_name("archive-verify.py"))
archive_verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive_verify)
PRODUCTS = ("landing", "order", "booking", "cash", "kos", "laundry", "absen")
DB_COUNTS = {p: 1 for p in ("order", "booking", "kos", "laundry", "absen")}
SHA = re.compile(r"[a-f0-9]{64}")
REV = re.compile(r"[a-f0-9]{40}")
ID = re.compile(r"[a-f0-9]{32}")
NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,62}")


def checked(path, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if not kind(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("unsafe record permissions")
    return info


def load(path):
    checked(path)
    if path.stat().st_size > 16 * 1024 * 1024:
        raise ValueError("record too large")
    data = json.loads(path.read_text())
    if not isinstance(data, dict):
        raise ValueError("invalid record")
    return data


def sha256(path):
    checked(path)
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def state(root, product):
    parent = root / "apps" / product / ".state"
    info = parent.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
        raise ValueError("unsafe state")
    path = parent / product
    checked(path, directory=True)
    return path


def release_fields(record, product=None):
    if not isinstance(record, dict):
        raise ValueError("invalid release")
    rev, image = record["revision"], record["image"]
    if not isinstance(rev, str) or not REV.fullmatch(rev):
        raise ValueError("invalid revision")
    if product in ("booking", "kos", "laundry", "absen") and isinstance(image, str):
        fields = image.split()
        if len(fields) != 2 or fields[1] != rev:
            raise ValueError("invalid Booking image revision")
        image = fields[0]
    if not isinstance(image, str) or not image.startswith("sha256:") or not SHA.fullmatch(image[7:]):
        raise ValueError("invalid image")
    return {"revision": rev, "image": image}


def release_status(root, product):
    row = {"product": product, "check": "release-record"}
    if product == "landing":
        return dict(row, status="WARN", reason="native release guard; no normalized record")
    try:
        folder = state(root, product)
        record = load(folder / "release.json")
        current = record if product in ("booking", "kos", "laundry", "absen") else record["current"]
        result = dict(row, current=release_fields(current, product))
        previous = record.get("previous")
        if previous is not None:
            result["previous"] = release_fields(previous, product)
        pending = folder / ("deployment-started" if product == "cash" else "pending.json")
        result["pending_marker_present"] = os.path.lexists(pending)
        # Cash deployment-started can remain as a durable installation marker.
        result["status"] = "WARN" if product != "cash" and result["pending_marker_present"] else "PASS"
        return result
    except FileNotFoundError:
        return dict(row, status="WARN", reason="no release record")
    except (OSError, ValueError, TypeError, KeyError):
        return dict(row, status="FAIL", reason="invalid release record")


def archive(folder, product, verify):
    checked(folder, directory=True)
    manifest = load(folder / "manifest.json")
    context = manifest["context"]
    archives = manifest["archives"]
    if not isinstance(context, str) or not SHA.fullmatch(context):
        raise ValueError("invalid migration context")
    if not isinstance(archives, dict) or len(archives) != DB_COUNTS[product]:
        raise ValueError("invalid archive count")
    if set(archives) != {product}:
        raise ValueError("database identity mismatch")
    for db, expected in archives.items():
        if not NAME.fullmatch(db) or not isinstance(expected, str) or not SHA.fullmatch(expected):
            raise ValueError("invalid manifest")
        path = folder / (db + ".dump")
        if checked(path).st_size == 0:
            raise ValueError("empty archive")
        if verify and sha256(path) != expected:
            raise ValueError("checksum mismatch")
    return {"id": folder.name, "status": "PASS", "database_count": len(archives),
            "age_seconds": max(0, int(time.time() - folder.stat().st_mtime)),
            "scope": "checksum" if verify else "inventory only"}


def backup_status(root, product, verify=False):
    row = {"product": product, "check": "backup"}
    if product == "landing":
        return dict(row, status="PASS", scope="no persistent database")
    try:
        folder = state(root, product)
        if product == "cash" or (product in DB_COUNTS and os.path.lexists(folder / "last-backup.json")):
            marker = folder / "last-backup.json"
            data = load(marker)
            mode, name = data["mode"], data["archive"]
            allowed_modes = {"local", "offsite"} if product == "cash" else {"local"}
            if mode not in allowed_modes or not isinstance(name, str) or not re.fullmatch(
                    r"[0-9]{8}T[0-9]{6}(?:[0-9]{6})?Z-[a-f0-9]{64}", Path(name).stem):
                raise ValueError("invalid backup marker")
            extension = ".tar" if mode == "local" else ".gpg"
            if Path(name).name != name or Path(name).suffix != extension:
                raise ValueError("backup marker mode and archive do not match")
            age = max(0, int(time.time() - marker.stat().st_mtime))
            # Cash can use a configured directory. Order/Booking always publish here.
            if mode == "local":
                local = folder / "backups"
                target = local / name
                if not os.path.lexists(target):
                    if product == "cash":
                        return dict(row, status="WARN", age_seconds=age,
                                    scope="default local archive missing; may be configured elsewhere")
                    raise ValueError("local backup referenced by marker is missing")
                checked(local, directory=True)
                if not checked(target).st_size:
                    raise ValueError("empty local backup")
                if not verify:
                    return dict(row, status="WARN" if age > 86400 else "PASS",
                                age_seconds=age, scope="local archive present; checksums not verified")
                if sha256(target) != name.rsplit("-", 1)[1].split(".")[0]:
                    raise ValueError("checksum mismatch")
                details = archive_verify.verify_archive(target, product)
                return dict(row, status="WARN" if age > 86400 else "PASS", age_seconds=age, **details)
            return dict(row, status="WARN" if age > 86400 or verify else "PASS",
                        age_seconds=age, scope="marker only; remote/custom archive not verified")
        backups = folder / "migration-backups"
        checked(backups, directory=True)
        rows = []
        for item in sorted(backups.iterdir()):
            if not ID.fullmatch(item.name):
                continue
            try:
                rows.append(archive(item, product, verify))
            except (OSError, ValueError, TypeError, KeyError):
                rows.append({"id": item.name, "status": "FAIL", "reason": "invalid or corrupt archive"})
        # Migration archives are event driven, not a daily disaster-recovery backup.
        return dict(row, status="FAIL" if any(x["status"] == "FAIL" for x in rows) else "WARN",
                    scope="migration database archives only; daily/offsite coverage not established", archives=rows)
    except FileNotFoundError:
        return dict(row, status="WARN", scope="no backup evidence")
    except (OSError, ValueError, TypeError, KeyError, tarfile.TarError, EOFError):
        return dict(row, status="FAIL", scope="invalid backup record or checksum")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("release-status", "backup-status", "backup-verify"))
    parser.add_argument("product", choices=(*PRODUCTS, "all"))
    args = parser.parse_args()
    products = PRODUCTS if args.product == "all" else (args.product,)
    rows = [release_status(ROOT, p) if args.action == "release-status" else
            backup_status(ROOT, p, args.action == "backup-verify") for p in products]
    print(json.dumps({"checks": rows}, indent=2))
    return 1 if any(row["status"] == "FAIL" for row in rows) else 0


if __name__ == "__main__":
    raise SystemExit(main())
