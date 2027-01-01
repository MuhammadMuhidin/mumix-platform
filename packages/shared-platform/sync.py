"""Keep canonical authentication primitives in independent product build contexts."""
import argparse
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parents[1]
APPS = ("apps/booking", "apps/cash", "apps/order", "apps/kos", "apps/laundry", "apps/absen")
NEW_PRODUCTS = ("apps/kos", "apps/laundry", "apps/absen")
FILES = ("security.mjs", "security.d.mts")
HEADER = b"// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    drift = []
    for app in APPS:
        for name in FILES + (("tenant-db.mjs", "account-auth.mjs", "signup.mjs") if app in NEW_PRODUCTS else ()) + (("migration.mjs",) if app in NEW_PRODUCTS or app == "apps/booking" else ()):
            target = ROOT / app / "src/shared" / ("platform-" + name)
            content = (SOURCE / name).read_bytes()
            if name == "account-auth.mjs":
                content = content.replace(b"'./security.mjs'", b"'./platform-security.mjs'").replace(b"'./tenant-db.mjs'", b"'./platform-tenant-db.mjs'")
            if name == "signup.mjs":
                content = content.replace(b"'./security.mjs'", b"'./platform-security.mjs'").replace(b"'./tenant-db.mjs'", b"'./platform-tenant-db.mjs'").replace(b"'../shared-smtp/signup.mjs'", b"'./password-email/signup.mjs'")
            content = HEADER + content
            if target.is_file() and target.read_bytes() == content:
                continue
            if args.check:
                drift.append(str(target.relative_to(ROOT)))
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
        if app in NEW_PRODUCTS:
            target = ROOT / app / "tests/integration/signup.test.mjs"
            content = (SOURCE / "signup.integration.test.mjs").read_bytes().replace(b"__PRODUCT__", app.rsplit("/", 1)[-1].encode())
            if not target.is_file() or target.read_bytes() != content:
                if args.check:
                    drift.append(str(target.relative_to(ROOT)))
                else:
                    target.write_bytes(content)
    if drift:
        parser.exit(1, "Shared platform copies differ:\n" + "\n".join(drift) + "\n")


if __name__ == "__main__":
    main()
