"""Verify local DB/object archives without extraction or any Docker mutation."""
import hashlib
import json
import re
import tarfile
from pathlib import Path

SHA = re.compile(r"[a-f0-9]{64}")
BUCKETS = {"order": "order-menu", "booking": "booking-private"}
MAX_MANIFEST = 32 * 1024 * 1024


def json_member(archive, name):
    member = archive.getmember(name)
    if not member.isfile() or member.size > MAX_MANIFEST:
        raise ValueError("invalid manifest member")
    with archive.extractfile(member) as stream:
        return json.load(stream)


def digest_member(archive, name):
    member = archive.getmember(name)
    if not member.isfile():
        raise ValueError("archive member is not regular")
    with archive.extractfile(member) as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_objects(stream):
    with tarfile.open(fileobj=stream, mode="r:") as archive:
        names = archive.getnames()
        if len(names) != len(set(names)) or "inventory.json" not in names:
            raise ValueError("invalid object archive")
        inventory = json_member(archive, "inventory.json")
        if not isinstance(inventory, dict):
            raise ValueError("invalid object inventory")
        members = set()
        for key, row in inventory.items():
            if not isinstance(key, str) or not key or not isinstance(row, dict):
                raise ValueError("invalid object entry")
            member, checksum, mime = row["member"], row["digest"], row["mime"]
            if (not isinstance(member, str) or not re.fullmatch(r"0|[1-9][0-9]*", member)
                    or member in members or not isinstance(checksum, str) or not SHA.fullmatch(checksum)
                    or not isinstance(mime, str) or not mime or "\r" in mime or "\n" in mime):
                raise ValueError("invalid object metadata")
            if digest_member(archive, member) != checksum:
                raise ValueError("object checksum mismatch")
            members.add(member)
        if set(names) != members | {"inventory.json"}:
            raise ValueError("unexpected object members")
        return len(members)


def verify_archive(path, product):
    """Check payload bytes and object inventory; this is NOT a restore drill."""
    with tarfile.open(path, "r:") as archive:
        names = archive.getnames()
        if names != ["database.dump", "objects.tar", "manifest.json"]:
            raise ValueError("invalid backup members")
        if not all(member.isfile() for member in archive.getmembers()):
            raise ValueError("invalid backup member type")
        manifest = json_member(archive, "manifest.json")
        if not isinstance(manifest, dict):
            raise ValueError("invalid backup manifest")
        if product in BUCKETS and (manifest.get("product") != product
                                   or manifest.get("bucket") != BUCKETS[product]
                                   or manifest.get("format") != 1):
            raise ValueError("backup product mismatch")
        for name, key in (("database.dump", "database"), ("objects.tar", "objects")):
            checksum = manifest[key]
            if not isinstance(checksum, str) or not SHA.fullmatch(checksum):
                raise ValueError("invalid payload checksum")
            if digest_member(archive, name) != checksum:
                raise ValueError("payload checksum mismatch")
        if not archive.getmember("database.dump").size:
            raise ValueError("empty database backup")
        with archive.extractfile("objects.tar") as stream:
            count = verify_objects(stream)
        return {"object_count": count, "scope": "archive and object checksums; restore not executed"}
