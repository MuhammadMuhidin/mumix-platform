import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import operator_state


class OperatorStateTests(unittest.TestCase):
    def test_product_preflight_rejects_unsafe_state(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            for product in ("order", "booking", "cash", "kos", "laundry", "absen"):
                with self.subTest(product=product):
                    parent = root / "apps" / product / ".state"
                    parent.mkdir(mode=0o700, parents=True)
                    parent.chmod(0o777)
                    with self.assertRaises(ValueError):
                        operator_state.product_preflight(root, product, environ={})
                    self.assertEqual(parent.stat().st_mode & 0o777, 0o777)
                    parent.chmod(0o700)
                    state = parent / product
                    if state != parent:
                        state.mkdir(mode=0o700)
                    backup = state / ("backups" if product == "cash" else "migration-backups")
                    backup.symlink_to(root)
                    with self.assertRaisesRegex(ValueError, "symlink"):
                        operator_state.product_preflight(root, product, environ={})
                    backup.unlink()
                    operator_state.product_preflight(root, product, environ={})

    def test_legacy_parent_and_missing_state(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            for product in ("order", "booking"):
                parent = root / "apps" / product / ".state"
                operator_state.product_preflight(root, product, environ={})
                self.assertFalse(parent.exists())
                parent.mkdir(mode=0o755, parents=True)
                parent.chmod(0o755)
                operator_state.product_preflight(root, product, environ={})
                self.assertFalse((parent / product).exists())
            operator_state.product_preflight(root, "landing", environ={})

    def test_wrong_owner_refused(self):
        with tempfile.TemporaryDirectory() as root:
            with patch.object(os, "geteuid", return_value=os.geteuid() + 1):
                with self.assertRaisesRegex(ValueError, "milik operator"):
                    operator_state.directory(root)

    def test_cash_override_symlink_refused(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root)
            link = path / "link"
            link.symlink_to(path)
            with self.assertRaisesRegex(ValueError, "symlink"):
                operator_state.product_preflight(path, "cash", environ={"CASH_STATE_ROOT": str(link)})

    def test_create_rejects_existing_and_dangling_symlinks(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            existing = root / "existing"
            existing.mkdir(mode=0o700)
            for target in (existing, root / "missing"):
                for parents in (False, True):
                    with self.subTest(target=target, parents=parents):
                        link = root / "link"
                        link.symlink_to(target)
                        with self.assertRaisesRegex(ValueError, "symlink"):
                            operator_state.directory(link, create=True, parents=parents)
                        self.assertTrue(link.is_symlink())
                        self.assertEqual(link.readlink(), target)
                        link.unlink()
            self.assertFalse((root / "missing").exists())

    def test_exclusive_lock_rejects_contention_and_symlink(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "operator.lock"
            with operator_state.exclusive_lock(path):
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                with self.assertRaisesRegex(SystemExit, "Operasi lain"):
                    with operator_state.exclusive_lock(path):
                        self.fail("lock was not exclusive")
            with operator_state.exclusive_lock(path):
                pass
            path.unlink()
            path.symlink_to(Path(root) / "missing")
            with self.assertRaises(SystemExit):
                with operator_state.exclusive_lock(path):
                    self.fail("symlink lock accepted")

    def test_rollout_and_admin_policy(self):
        current = {"revision": "a" * 40}
        rev = current["revision"]
        self.assertEqual(operator_state.rollout_decision("deploy", None, None, rev), "rollout")
        self.assertEqual(operator_state.rollout_decision("deploy", current, None, rev), "verify")
        self.assertEqual(operator_state.rollout_decision("update", current, None, rev), "verify")
        self.assertEqual(operator_state.rollout_decision("update", current, {"revision": rev}, rev), "rollout")
        self.assertEqual(operator_state.rollout_decision("update", current, None, "b" * 40), "rollout")
        with self.assertRaises(SystemExit):
            operator_state.rollout_decision("deploy", current, None, "b" * 40)
        with self.assertRaises(SystemExit):
            operator_state.rollout_decision("update", None, None, rev)
        operator_state.require_admin_release(current, None, rev)
        for release, pending, revision in ((None, None, rev), (current, {"revision": rev}, rev), (current, None, "b" * 40)):
            with self.assertRaises(SystemExit):
                operator_state.require_admin_release(release, pending, revision)

    def test_private_json_reader_and_legacy_normalization(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "release.json"
            self.assertIsNone(operator_state.read_json(path))
            self.assertEqual(operator_state.read_json(path, missing={}), {})
            revision = "a" * 40
            operator_state.write_text(path, '{"revision":"' + revision + '"}')
            flat = operator_state.read_json(path)
            for product in ("booking", "kos", "laundry", "absen"):
                self.assertEqual(operator_state.active_release(flat, product)["revision"], revision)
            for product in ("order", "cash"):
                self.assertEqual(operator_state.active_release({"current": flat}, product)["revision"], revision)
            with self.assertRaises(ValueError):
                operator_state.active_release({}, "cash")
            path.chmod(0o644)
            with self.assertRaises(ValueError):
                operator_state.read_json(path)
            path.chmod(0o600)
            for invalid in ('{"a":1,"a":2}', "[]", "{"):
                operator_state.write_text(path, invalid)
                with self.assertRaises(ValueError):
                    operator_state.read_json(path)
            path.unlink()
            path.symlink_to(Path(root) / "missing")
            with self.assertRaises(ValueError):
                operator_state.read_json(path)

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
