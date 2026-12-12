"""Local backup mode, archive integrity and failure before migration."""
import hashlib
import io
import tarfile
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra"))
import ops


class LocalBackupTest(unittest.TestCase):
    def test_default_and_legacy_modes(self):
        self.assertEqual(ops.backup_mode({}), "local")
        self.assertEqual(ops.backup_mode({"BACKUP_REMOTE": ""}), "local")
        self.assertEqual(ops.backup_mode({"BACKUP_REMOTE": "user@host:/backup"}), "offsite")
        self.assertEqual(ops.backup_mode({"BACKUP_MODE": "local", "BACKUP_REMOTE": "old"}), "local")
        with self.assertRaises(SystemExit):
            ops.backup_mode({"BACKUP_MODE": "skip"})

    def test_private_verified_archive_and_corruption(self):
        with tempfile.TemporaryDirectory() as root, patch.object(ops, "env", {"STORAGE_BUCKET": "fixture"}, create=True):
            root = Path(root)
            source = root/"source"
            source.mkdir(mode=0o700)
            destination = root/"backups"
            destination.mkdir(mode=0o700)
            (source/"database.dump").write_bytes(b"synthetic-db")
            with tarfile.open(source/"objects.tar", "w") as archive:
                member = tarfile.TarInfo("inventory.json")
                member.size = 2
                archive.addfile(member, io.BytesIO(b"{}"))
            manifest = dict(database=ops.digest(source/"database.dump"), objects=ops.digest(source/"objects.tar"),
                            bucket="fixture", schema=[], ledger=None)
            (source/"manifest.json").write_text(json.dumps(manifest))
            previous = os.umask(0o077)
            try:
                name = ops.publish_local_backup(source, destination)
                archive = destination/name
                self.assertTrue(name.endswith("-"+hashlib.sha256(archive.read_bytes()).hexdigest()+".tar"))
                self.assertEqual(archive.stat().st_mode & 0o777, 0o600)
                extracted = root/"extracted"
                extracted.mkdir()
                self.assertEqual(ops.read_backup_tar(archive, extracted), manifest)
                (source/"database.dump").write_bytes(b"corrupt")
                with self.assertRaises(SystemExit):
                    ops.publish_local_backup(source, destination)
                self.assertEqual(list(destination.iterdir()), [archive])
            finally:
                os.umask(previous)

    def test_failed_backup_restores_only_the_verified_active_frontend(self):
        cid = "a" * 64
        release = {"schema": ["old"], "image": "sha256:" + "b" * 64}
        commands = []

        def compose(*args, **kwargs):
            commands.append(args)
            if args[0] == "ps":
                return Mock(stdout=cid)
            if "pg_dump" in args and "--version" not in args:
                raise subprocess.CalledProcessError(1, args)

        with tempfile.TemporaryDirectory() as root, \
             patch.object(ops, "record", {"current": release}, create=True), \
             patch.object(ops, "env", {}, create=True), \
             patch.object(ops, "local_backup_dir", return_value=Path(root)), \
             patch.object(ops, "history", return_value=["old"]), \
             patch.object(ops, "output", return_value=release["image"]), \
             patch.object(ops, "dc", side_effect=compose), \
             patch.object(ops, "check_readiness") as readiness, \
             patch.object(ops.migration_rollout, "start_existing") as start:
            with self.assertRaises(subprocess.CalledProcessError):
                ops.backup(resume=False)
            self.assertEqual(commands[0][-2:], ("pg_dump", "--version"))
            self.assertEqual(commands[1][-2:], ("pg_restore", "--version"))
            self.assertIn(("stop", "-t", "45", "frontend"), commands)
            start.assert_called_once_with([cid], timeout=180, output=ops.output, run=ops.run)
            readiness.assert_called_once()

    def test_default_private_path_and_unsafe_directory_rejected(self):
        with tempfile.TemporaryDirectory() as root, patch.object(ops, "env", {}, create=True):
            directory = Path(root)/"cash"
            directory.mkdir(mode=0o700)
            with patch.object(ops, "directory", directory, create=True):
                path = ops.local_backup_dir()
                self.assertEqual(path, directory/"backups")
                self.assertEqual(path.stat().st_mode & 0o777, 0o700)
                path.chmod(0o755)
                with self.assertRaises(SystemExit):
                    ops.local_backup_dir()
                path.rmdir()
                path.symlink_to(directory, target_is_directory=True)
                with self.assertRaises(SystemExit):
                    ops.local_backup_dir()
