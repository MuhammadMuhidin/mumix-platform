"""Explicitly initialize private backup keys; not a scheduler installer yet."""
import argparse
import getpass
import json
from pathlib import Path

from archive import private_dir, key_setup, PRODUCTS
from monitoring import atomic_json, status, TOKEN, CHAT

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("initialize-keys", "configure-telegram", "status"))
    args = parser.parse_args()
    # Outside checkout; do not add product secrets to repository.
    root = private_dir(Path.home() / ".mumix-backup")
    keys = private_dir(root / "keys")
    state = private_dir(root / "status")
    if args.action == "initialize-keys":
        for product in sorted(PRODUCTS):
            key_setup(keys / product)
            private_dir(root / product)
        print("Key files initialized without rotation. Store recovery copies separately.")
        print("No timer installed. Production integration is not enabled.")
    elif args.action == "configure-telegram":
        path = root / "telegram.json"
        if path.exists() or path.is_symlink():
            raise SystemExit("Telegram configuration already exists; no automatic replacement.")
        token = getpass.getpass("Telegram Bot Token: ").strip()
        chat = getpass.getpass("Telegram Chat ID: ").strip()
        if not TOKEN.fullmatch(token) or not CHAT.fullmatch(chat):
            raise SystemExit("Invalid Telegram configuration.")
        atomic_json(path, {"token": token, "chat_id": chat})
        print("Private Telegram configuration saved; no scheduler activated.")
    else:
        rows = status(state)
        print(json.dumps({"events": rows, "production_integration": "not-enabled"}, indent=2))

if __name__ == "__main__":
    main()
