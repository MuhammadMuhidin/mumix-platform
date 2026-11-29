"""Validate configured CPU ceilings against the target Docker daemon."""
import json
import sys
from decimal import Decimal, InvalidOperation


def check(config, available):
    if not available.is_finite() or available < 1:
        raise ValueError("Invalid Docker daemon CPU count")
    errors = []
    for name, service in config["services"].items():
        if "cpus" not in service:
            continue
        try:
            limit = Decimal(str(service["cpus"]))
            if not limit.is_finite() or not Decimal("0.01") <= limit <= available:
                errors.append(name)
        except (InvalidOperation, ValueError):
            errors.append(name)
    return errors


def main():
    try:
        available = Decimal(sys.argv[1])
        errors = check(json.load(sys.stdin), available)
    except (IndexError, InvalidOperation, KeyError, TypeError, ValueError):
        sys.exit("Cannot validate Docker CPU limits; check daemon and Compose configuration.")
    if errors:
        sys.exit(
            "CPU limit exceeds daemon capacity or is invalid for: "
            + ", ".join(errors)
            + f" (Docker CPUs: {available}). Adjust WEDDING_NODE_CPUS, "
            "WEDDING_BACKEND_CPUS or WEDDING_WORKER_CPUS in .env."
        )


if __name__ == "__main__":
    main()
