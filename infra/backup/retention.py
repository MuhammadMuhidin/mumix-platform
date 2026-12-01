"""Retention decisions over authenticated catalog entries, never raw filenames."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import re

SHA = re.compile(r"[0-9a-f]{64}\.gpg")


@dataclass(frozen=True)
class Entry:
    archive: str
    created: datetime
    kind: str
    verified: bool
    pinned: bool = False


def expired(entries, now, new_verified):
    """Pure planning. Caller holds native lock, checks authenticated catalog,
    pins restore inputs, and revalidates each candidate before deletion.
    Unknown/invalid entries are never automatically deleted.
    """
    if now.tzinfo is None:
        raise ValueError("Timezone-aware time required")
    seen = set()
    for row in entries:
        if row.archive in seen or not SHA.fullmatch(row.archive):
            raise ValueError("Invalid or duplicate catalog entry")
        seen.add(row.archive)
        if row.created.tzinfo is None or row.created > now or row.kind not in {"daily", "manual", "pre-migration"}:
            raise ValueError("Invalid catalog metadata")
    valid = [row for row in entries if row.verified]
    if not valid or new_verified not in {row.archive for row in valid}:
        return ()
    latest = max(valid, key=lambda row: row.created)
    return tuple(sorted(row.archive for row in valid
                        if not row.pinned and row.archive not in {latest.archive, new_verified}
                        and row.kind != "manual"
                        and now - row.created >= timedelta(days=30 if row.kind == "pre-migration" else 7)))
