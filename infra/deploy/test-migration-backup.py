"""No Docker required: exercise the archive publication and verification contract."""
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("migration_backup", Path(__file__).with_name("migration-backup.py"))
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        old = os.umask(0o077)
        self.addCleanup(os.umask, old)
        self.context = "a" * 64

    def fake_docker(self, args, **kwargs):
        if "pg_dump" in args:
            kwargs["stdout"].write(b"archive contents")
        else:
            self.assertIn("pg_restore", args)
            self.assertEqual(kwargs["stdin"].read(), b"archive contents")

    def test_create_verify_and_detect_tampering(self):
        with patch.object(backup, "container", return_value="b" * 64), patch.object(backup.subprocess, "run", side_effect=self.fake_docker) as run:
            token = backup.create(self.root, "booking", self.context, ["booking"])
            self.assertEqual(run.call_count, 2)
        self.assertEqual(backup.verify(self.root, token, self.context, ["booking"]), token)
        with self.assertRaises(ValueError):
            backup.verify(self.root, token, "c" * 64, ["booking"])
        (self.root / token / "booking.dump").write_bytes(b"corrupt")
        with self.assertRaises(ValueError):
            backup.verify(self.root, token, self.context, ["booking"])

    def test_failed_decode_never_publishes_backup(self):
        def fail(args, **kwargs):
            if "pg_restore" in args:
                raise subprocess.CalledProcessError(1, args)
            self.fake_docker(args, **kwargs)
        with patch.object(backup, "container", return_value="b" * 64), patch.object(backup.subprocess, "run", side_effect=fail):
            with self.assertRaisesRegex(backup.BackupError, "pg_restore gagal"):
                backup.create(self.root, "order", self.context, ["order"])
        self.assertEqual(list(self.root.iterdir()), [])

    def test_preflight_checks_tools_and_leaves_no_archive(self):
        with patch.object(backup, "container", return_value="b" * 64), patch.object(backup.subprocess, "run") as run:
            backup.preflight(self.root, "order")
            self.assertEqual([call.args[0][-2:] for call in run.call_args_list],
                             [["pg_dump", "--version"], ["pg_restore", "--version"]])
            self.assertEqual(list(self.root.iterdir()), [])
            run.side_effect = subprocess.CalledProcessError(127, ["docker", "exec"])
            with self.assertRaisesRegex(backup.BackupError, "pg_dump gagal.*127"):
                backup.preflight(self.root, "order")

    def test_unsafe_directory_rejected(self):
        folder = self.root / "public"
        folder.mkdir()
        folder.chmod(0o755)
        with self.assertRaises(ValueError):
            backup.private_dir(folder)


if __name__ == "__main__":
    unittest.main()
