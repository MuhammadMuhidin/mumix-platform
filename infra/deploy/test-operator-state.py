import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import operator_state


class OperatorStateTests(unittest.TestCase):
    def test_private_atomic_replacement(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "release.json"
            operator_state.write_text(path, "first")
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            operator_state.write_text(path, "second")
            self.assertEqual(path.read_text(), "second")
            self.assertEqual(list(path.parent.iterdir()), [path])

    def test_failed_replace_preserves_old_state(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "release.json"
            operator_state.write_text(path, "old")
            with patch.object(os, "replace", side_effect=OSError("fixture")):
                with self.assertRaises(OSError):
                    operator_state.write_text(path, "new")
            self.assertEqual(path.read_text(), "old")
            self.assertEqual(list(path.parent.iterdir()), [path])

    def test_unsafe_destination_refused(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root)
            target = folder / "target"
            target.write_text("preserve")
            target.chmod(0o600)
            link = folder / "release.json"
            link.symlink_to(target)
            with self.assertRaises(ValueError):
                operator_state.write_text(link, "new")
            self.assertEqual(target.read_text(), "preserve")
            target.chmod(0o644)
            with self.assertRaises(ValueError):
                operator_state.write_text(target, "new")

    def test_unsafe_parent_refused(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "state"
            folder.mkdir(mode=0o777)
            folder.chmod(0o777)
            with self.assertRaises(ValueError):
                operator_state.write_text(folder / "release.json", "new")


if __name__ == "__main__":
    unittest.main()
