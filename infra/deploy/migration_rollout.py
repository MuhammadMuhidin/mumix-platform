"""Pre-migration recovery under the caller's product-specific operator lock."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import time

import operator_state

ERRORS = (OSError, ValueError, subprocess.SubprocessError, SystemExit)
PRE_MIGRATION_ERRORS = (*ERRORS, KeyboardInterrupt)
CONTAINER_ID = re.compile(r"[a-f0-9]{12,64}")


def docker_output(args):
    return subprocess.check_output(args, text=True).strip()


def wait_existing(containers, *, timeout=240, output=docker_output):
    deadline = time.monotonic() + timeout
    for container in containers:
        while True:
            state = output(["docker", "inspect", "--format",
                            "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}", container])
            if state == "running healthy":
                break
            if state not in ("running starting", "running unhealthy") or time.monotonic() >= deadline:
                raise SystemExit("Container rilis lama belum sehat; periksa status dan log.")
            time.sleep(2)


def start_existing(containers, *, timeout=240, output=docker_output, run=subprocess.check_call):
    """Start the inspected containers by ID, without a Compose recreate."""
    if not containers or not all(CONTAINER_ID.fullmatch(container) for container in containers):
        raise SystemExit("Identitas container untuk pemulihan tidak valid.")
    run(["docker", "start", *containers], stdout=subprocess.DEVNULL)
    wait_existing(containers, timeout=timeout, output=output)


def release_frontend(release, read_schema, find_frontend, *, output=docker_output):
    if read_schema() != release["schema"]:
        raise SystemExit("Pemulihan frontend ditolak: histori migrasi berbeda dari rilis aktif.")
    container = find_frontend()
    if (not CONTAINER_ID.fullmatch(container) or
            output(["docker", "inspect", "--format", "{{.Image}}", container]) != release["image"].split()[0]):
        raise SystemExit("Pemulihan frontend ditolak: container asli rilis aktif tidak ditemukan.")
    return container


def pending_update(pending):
    revision = pending.get("revision")
    if pending.get("action") != "update" or not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise SystemExit("State rollout bukan update yang dapat dipulihkan.")
    return revision


def resume_pending_frontend(path, pending, verified_container, ready):
    container = verified_container()
    # Once the writer starts, a snapshot from before that start is stale.
    if "migration_backup" in pending:
        state = {key: value for key, value in pending.items() if key != "migration_backup"}
        operator_state.write_text(path, json.dumps(state) + "\n")
    start_existing([container])
    ready()


def database_backup(product, before, expected, backup_id=None, *, preflight=False):
    context = hashlib.sha256(json.dumps([before, expected], sort_keys=True).encode()).hexdigest()
    action = "preflight" if preflight else "verify" if backup_id else "create"
    command = [sys.executable, str(Path(__file__).with_name("migration-backup.py")), action, product, context]
    if action == "verify":
        command.append(backup_id)
    return subprocess.check_output([*command, product], text=True).strip()


def before_migration(product, active_schema, expected, read_schema, pending_path, pending, stop, recover):
    """Quiesce the writer and publish backup evidence before running any migration."""
    changes_schema = active_schema != expected
    backup_id = pending.get("migration_backup") if changes_schema else None
    if not backup_id and read_schema() != active_schema:
        raise SystemExit("Histori database berbeda dari rilis aktif tanpa backup yang cocok.")
    if changes_schema and not backup_id:
        database_backup(product, active_schema, expected, preflight=True)
    try:
        stop()
        if changes_schema:
            if not backup_id and read_schema() != active_schema:
                raise SystemExit("Histori database berubah saat frontend dihentikan. Backup dibatalkan.")
            archive = database_backup(product, active_schema, expected, backup_id)
            state = dict(pending, migration_backup=archive)
            operator_state.write_text(pending_path, json.dumps(state) + "\n")
    except PRE_MIGRATION_ERRORS:
        try:
            # Only a previously durable reference needs invalidation: if the
            # new record was published despite an fsync error, read it back.
            recover(json.loads(pending_path.read_text()))
        except ERRORS:
            print("Frontend lama belum dapat dipulihkan secara aman; pending dipertahankan.", file=sys.stderr)
        else:
            print("Frontend lama kembali sehat; percobaan ini belum menjalankan migrasi.", file=sys.stderr)
        raise


if __name__ == "__main__":
    try:
        start_existing(sys.argv[1:])
    except (OSError, ValueError, subprocess.SubprocessError):
        raise SystemExit("Container rilis lama gagal dipulihkan; periksa status dan log.") from None
