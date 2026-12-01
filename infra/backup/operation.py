"""Full encrypted maintenance backup; called under each product's existing lock.

Experimental until Docker acceptance. Never invokes a migration or timer.
"""
import os
import subprocess
import tempfile
from pathlib import Path

from adapters import capture_standard
from archive import private_dir, private_file, publish, open_verified
from monitoring import event, record
from jobs import serial_lock
from restore import restore_standard

def root_paths(product):
    root = Path.home() / ".mumix-backup"
    # Setup must have been performed explicitly; do not regenerate lost keys.
    if not root.is_dir() or not (root / "keys").is_dir():
        raise ValueError("Run explicit backup key initialization first")
    private_dir(root)
    private_dir(root / "keys")
    key = root / "keys" / product
    private_file(key)
    destination = private_dir(root / product)
    state = private_dir(root / "status")
    return root, key, destination, state

def docker_runner(*args, **kwargs):
    return subprocess.run(["docker", *args], check=True, timeout=7200, **kwargs)

def experimental():
    if os.environ.get("MUMIX_BACKUP_EXPERIMENTAL") != "1":
        raise SystemExit("Backup integration is experimental; Docker acceptance is required before production use.")

def manual_backup(product, config, active, settings, verify, stop, resume, docker=docker_runner, capture=capture_standard):
    experimental()
    if os.environ.get("MUMIX_BACKUP_ALLOW_DOWNTIME") != "1":
        raise SystemExit("Maintenance backup stops writers; explicit downtime approval required.")
    root, key, destination, state = root_paths(product)
    # Native product lock is already held. Global lock must be nonblocking to
    # avoid cross-product lock cycles. Never let retention run concurrently.
    with serial_lock(root / "serial.lock"):
        try:
            verify()
            with tempfile.TemporaryDirectory(dir=destination, prefix=".snapshot-") as tmp:
                payload = private_dir(Path(tmp) / "payload")
                # Always try to resume even if the stop command partially fails.
                try:
                    stop()
                    meta = capture(product, config, active, settings, payload, docker)
                finally:
                    resume()
                verify()
                archive = publish(product, payload, meta, key, destination)
                print("Backup verified:", archive.name)
            record(state, event(product, "backup", "ok"))
            return archive
        except (Exception, SystemExit):
            record(state, event(product, "backup", "failed"))
            raise

def restore_test(product, archive_name, docker=docker_runner):
    experimental()
    root, key, destination, state = root_paths(product)
    import re
    if not isinstance(archive_name, str) or not re.fullmatch(r"[0-9a-f]{64}\.gpg", archive_name):
        raise ValueError("Select exact archive filename")
    with serial_lock(root / "serial.lock"):
        try:
            if product == "wedding":
                from wedding import restore_wedding
                result = restore_wedding(destination / archive_name, key, destination, docker)
            else:
                result = restore_standard(product, destination / archive_name, key, destination, docker)
            record(state, event(product, "restore-test", "ok"))
            print("Restore verified:", result["archive"])
            return result
        except (Exception, SystemExit):
            record(state, event(product, "restore-test", "failed"))
            raise
