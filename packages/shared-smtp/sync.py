#!/usr/bin/env python3
"""Keep the recovery library available in each independent product build context."""
import argparse
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parents[1]
APPS = (
    "apps/booking",
    "apps/cash",
    "apps/order",
    "apps/wedding/services/auth-service",
)
FILES = ("index.mjs", "index.d.mts", "recovery.mjs", "recovery.d.mts", "message.mjs", "marks.mjs", "notification.mjs", "notification-worker.mjs", "notification-worker.d.mts")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    drift = []
    for app in APPS:
        destination = ROOT / app / "src/shared/password-email"
        for name in FILES:
            source = SOURCE / name
            file = destination / name
            content = b"// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.\n" + source.read_bytes()
            if file.is_file() and file.read_bytes() == content:
                continue
            if args.check:
                drift.append(str(file.relative_to(ROOT)))
            else:
                destination.mkdir(parents=True, exist_ok=True)
                file.write_bytes(content)
    for service in ("order", "invitation"):
        file = ROOT / "apps/wedding/services" / (service + "-service") / "src/shared/notification-relay.ts"
        content = b"// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.\n" + (SOURCE / "wedding-relay.ts").read_bytes()
        if file.is_file() and file.read_bytes() == content:
            continue
        if args.check:
            drift.append(str(file.relative_to(ROOT)))
        else:
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(content)
    if drift:
        parser.exit(1, "Shared SMTP copies differ:\n" + "\n".join(drift) + "\n")


if __name__ == "__main__":
    main()
