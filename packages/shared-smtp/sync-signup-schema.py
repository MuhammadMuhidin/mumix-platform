#!/usr/bin/env python3
"""Generate signup migrations for the five non-Kas products before application."""
import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).with_name("signup-schema.sql")
TARGETS = {
    "order": ("apps/order/prisma/migrations/20270101000100_signup_trial/migration.sql", "outlets"),
    "booking": ("apps/booking/db/migrations/0020_signup_trial.sql", "tenants"),
    "kos": ("apps/kos/db/migrations/0014_signup_trial.sql", "outlets"),
    "laundry": ("apps/laundry/db/migrations/0012_signup_trial.sql", "outlets"),
    "absen": ("apps/absen/db/migrations/0011_signup_trial.sql", "outlets"),
}
VERIFICATION_TARGETS = {
    "cash": "apps/cash/prisma/migrations/202701010002_signup_verification/migration.sql",
    "order": "apps/order/prisma/migrations/20270101000200_signup_verification/migration.sql",
    "booking": "apps/booking/db/migrations/0021_signup_verification.sql",
    "kos": "apps/kos/db/migrations/0015_signup_verification.sql",
    "laundry": "apps/laundry/db/migrations/0013_signup_verification.sql",
    "absen": "apps/absen/db/migrations/0012_signup_verification.sql",
}
SEEN_TARGETS = {
    "cash": ("apps/cash/prisma/migrations/202701010003_signup_seen/migration.sql", "email"),
    "order": ("apps/order/prisma/migrations/20270101000300_signup_seen/migration.sql", "username"),
    "booking": ("apps/booking/db/migrations/0022_signup_seen.sql", "username"),
    "kos": ("apps/kos/db/migrations/0016_signup_seen.sql", "username"),
    "laundry": ("apps/laundry/db/migrations/0014_signup_seen.sql", "username"),
    "absen": ("apps/absen/db/migrations/0013_signup_seen.sql", "username"),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    template = SOURCE.read_text()
    entries = [
        (target, template.replace("__TENANT_TABLE__", table).replace("__CONTROL_ROLE__", product + "_control"))
        for product, (target, table) in TARGETS.items()
    ]
    verification = SOURCE.with_name("signup-verification-schema.sql").read_text()
    entries.extend((target, verification.replace("__CONTROL_ROLE__", product + "_control"))
                   for product, target in VERIFICATION_TARGETS.items())
    seen = SOURCE.with_name("signup-seen-schema.sql").read_text()
    entries.extend((target, seen.replace("__CONTROL_ROLE__", product + "_control")
                    .replace("__MIGRATOR_ROLE__", product + "_migrator")
                    .replace("__PRODUCT__", product).replace("__EMAIL_COLUMN__", column))
                   for product, (target, column) in SEEN_TARGETS.items())
    for target, content in entries:
        path = ROOT / target
        if args.check:
            if not path.is_file() or path.read_text() != content:
                raise SystemExit("Signup migration differs: " + target)
        else:
            if path.exists() and path.read_text() != content:
                raise SystemExit("Existing migration differs; never overwrite it: " + target)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content)


if __name__ == "__main__":
    main()
