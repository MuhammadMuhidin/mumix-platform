"""Conservative classification of pending migrations; no SQL execution."""
import hashlib
import re
from pathlib import Path

SHA = re.compile(r"[0-9a-f]{64}")
RISKS = {"normal", "high", "destructive"}


def classify(pending: dict[str, Path], reviewed: dict) -> str:
    """Only exact reviewed digests may be normal. Unknown defaults to high.
    Destructive changes require a separately reviewed procedure.
    """
    if not isinstance(reviewed, dict):
        raise ValueError("Invalid migration policy")
    result = "normal"
    for name, path in pending.items():
        if name not in reviewed:
            if result != "destructive":
                result = "high"
            continue
        item = reviewed[name]
        if not isinstance(item, dict) or set(item) != {"sha256", "risk"}:
            raise ValueError("Invalid migration review")
        digest = item["sha256"]
        if not isinstance(digest, str) or not SHA.fullmatch(digest):
            raise ValueError("Invalid migration digest")
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError("Migration review digest mismatch")
        risk = item["risk"]
        if not isinstance(risk, str) or risk not in RISKS:
            raise ValueError("Unknown migration risk")
        if risk == "destructive":
            result = risk
        elif risk == "high" and result != "destructive":
            result = risk
    return result
