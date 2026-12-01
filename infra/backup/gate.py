"""Fail-closed migration protection contract.

Call only inside native deployment lock, with verified active state and drained writers.
This module does not execute production migrations or replace a native guard by itself.
"""
import dataclasses
import hashlib
import json
import re
from pathlib import Path

from risk import classify
from archive import SHA, private_file, digest

REVISION = re.compile(r"[0-9a-f]{40}")


@dataclasses.dataclass(frozen=True)
class Plan:
    product: str
    revision: str
    prior: tuple
    desired: tuple
    risk: str
    engine_changed: bool

    @property
    def needs_backup(self):
        return self.prior != self.desired or self.engine_changed

    @property
    def needs_rehearsal(self):
        return self.needs_backup and self.risk in ("high", "destructive")


def rows(mapping):
    if not isinstance(mapping, dict):
        raise ValueError("Migration history must be a mapping")
    result = []
    for name, checksum in mapping.items():
        if not isinstance(name, str) or not name or not isinstance(checksum, str) or not SHA.fullmatch(checksum):
            raise ValueError("Malformed migration history")
        result.append((name, checksum))
    return tuple(sorted(result))


def plan(product, revision, applied, migration_files, reviewed, engine_changed=False):
    if product not in {"wedding", "cash", "order", "booking"} or not REVISION.fullmatch(revision):
        raise ValueError("Invalid migration identity")
    if not applied:
        raise ValueError("Existing update requires nonempty migration history")
    prior = rows(applied)
    desired = rows({name: hashlib.sha256(path.read_bytes()).hexdigest()
                    for name, path in migration_files.items()})
    # Never treat edits/deletions/reordering of already applied SQL as new migrations.
    if len(prior) > len(desired) or desired[:len(prior)] != prior:
        raise ValueError("Applied migration history is not an exact prefix")
    pending = {name: migration_files[name] for name, _ in desired[len(prior):]}
    risk = classify(pending, reviewed)
    if engine_changed and risk != "destructive":
        risk = "high"
    return Plan(product, revision, prior, desired, risk, bool(engine_changed))


def protect(plan, active_revision, backup, verify, rehearsal=None):
    """Require current archive evidence and optional rehearsal before allowing SQL.

    backup() returns an archive Path. verify(archive) returns authenticated metadata
    with product, revision, schema (normalized mapping), archive_sha256.
    rehearsal(archive, plan) returns proof bound to this exact plan and archive.
    Callbacks must use isolated targets; no automatic restore of production.
    """
    if not plan.needs_backup:
        return None
    if not REVISION.fullmatch(active_revision):
        raise ValueError("Invalid active revision")
    if plan.risk == "destructive":
        raise ValueError("Destructive migration requires dedicated reviewed procedure")
    archive = Path(backup())
    private_file(archive)
    expected_hash = digest(archive)
    if archive.name != expected_hash + ".gpg":
        raise ValueError("Backup checksum identity mismatch")
    evidence = verify(archive)
    if (evidence.get("product") != plan.product or evidence.get("revision") != active_revision
            or rows(evidence.get("schema")) != plan.prior
            or evidence.get("archive_sha256") != expected_hash):
        raise ValueError("Backup not bound to active release")
    if plan.needs_rehearsal:
        if rehearsal is None:
            raise ValueError("Migration rehearsal required")
        result = rehearsal(archive, plan)
        if (result.get("product") != plan.product or result.get("revision") != plan.revision
                or result.get("archive_sha256") != expected_hash
                or rows(result.get("schema")) != plan.desired
                or result.get("result") != "rehearsal-verified"):
            raise ValueError("Invalid isolated migration rehearsal")
    if digest(archive) != expected_hash:
        raise ValueError("Archive changed during protection")
    return archive
