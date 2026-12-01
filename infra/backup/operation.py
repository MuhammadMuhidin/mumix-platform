"""Full encrypted maintenance backup; called under each product's existing lock.

Experimental until Docker acceptance. Never invokes a migration or timer.
"""
import os
import subprocess
import tempfile
from pathlib import Path

from adapters import capture_standard
from archive import PRODUCTS, private_dir, private_file, publish, open_verified
from monitoring import event, record, notify
from jobs import serial_lock
from restore import restore_standard
from catalog import register, cleanup, select, record_restore, stamp

def root_paths(product):
    if product not in PRODUCTS:
        raise ValueError("Unknown backup product")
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
                    snapshot_at = stamp()
                    meta = capture(product, config, active, settings, payload, docker)
                finally:
                    resume()
                verify()
                meta["kind"] = "manual"
                meta["created_at"] = snapshot_at
                archive = publish(product, payload, meta, key, destination)
                register(product, key, destination, archive)
                cleanup(product, key, destination, archive.name)
                print("Backup verified:", archive.name)
            notify(root, event(product, "backup", "ok"))
            return archive
        except (Exception, SystemExit):
            notify(root, event(product, "backup", "failed"))
            raise

def restore_test(product, archive_name=None, docker=docker_runner, daily_only=False):
    experimental()
    root, key, destination, state = root_paths(product)
    import re
    if archive_name is not None and (not isinstance(archive_name, str) or not re.fullmatch(r"[0-9a-f]{64}\.gpg", archive_name)):
        raise ValueError("Select exact archive filename")
    with serial_lock(root / "serial.lock"):
        archive = None
        try:
            archive = select(product, key, destination, archive_name, daily_only=daily_only)
            if product == "wedding":
                from wedding import restore_wedding
                result = restore_wedding(archive, key, destination, docker)
            else:
                result = restore_standard(product, archive, key, destination, docker)
            record_restore(product, key, destination, archive.name, "ok")
            notify(root, event(product, "restore-test", "ok"))
            print("Restore verified:", result["archive"])
            return result
        except (Exception, SystemExit):
            if archive is not None:
                record_restore(product, key, destination, archive.name, "failed")
            notify(root, event(product, "restore-test", "failed"))
            raise
