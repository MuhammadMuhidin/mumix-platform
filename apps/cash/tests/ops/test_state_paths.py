"""State path policy without touching host production data."""
import fcntl
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra"))
import state_paths


class StatePathsTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.product = root / "product"
        self.product.mkdir()
        self.legacy = root / "legacy"
        self.override = root / "override"
        for patcher in (patch.object(state_paths, "PRODUCT", self.product),
                        patch.object(state_paths, "LEGACY_ROOT", self.legacy),
                        patch.dict(os.environ, {"CASH_STATE_ROOT": ""})):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_default_private_and_isolated(self):
        for project in ("cash", "cash-drill-test", "cash-restore-test"):
            path = state_paths.state_directory(project)
            self.assertEqual(path, self.product / ".state" / project)
            self.assertEqual(path.stat().st_mode & 0o777, 0o700)
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
        self.assertFalse(self.legacy.exists())

    def test_explicit_override(self):
        with patch.dict(os.environ, {"CASH_STATE_ROOT": str(self.override)}):
            self.assertEqual(state_paths.state_directory("cash-drill-test"), self.override / "cash-drill-test")

    def test_existing_legacy_release_blocks_new_state(self):
        old = self.legacy / "cash"
        old.mkdir(parents=True)
        record = old / "release.json"
        record.write_text("{}")
        with self.assertRaisesRegex(SystemExit, "State Cash lama"):
            state_paths.state_directory("cash")
        self.assertFalse((self.product / ".state").exists())
        self.assertEqual(record.read_text(), "{}")

    def test_idle_legacy_lock_is_safe_but_active_lock_blocks(self):
        old = self.legacy / "cash"
        old.mkdir(parents=True)
        with (old / "ops.lock").open("w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            with self.assertRaisesRegex(SystemExit, "masih berjalan"):
                state_paths.state_directory("cash")
        self.assertEqual(state_paths.state_directory("cash"), self.product / ".state" / "cash")

    def test_reject_insecure_state_and_symlink(self):
        root = self.product / ".state"
        root.mkdir(mode=0o755)
        root.chmod(0o755)
        with self.assertRaisesRegex(SystemExit, "0700"):
            state_paths.state_directory("cash")
        root.rmdir()
        root.symlink_to(self.override)
        with self.assertRaisesRegex(SystemExit, "symlink"):
            state_paths.state_directory("cash")
