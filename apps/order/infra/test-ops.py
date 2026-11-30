"""Offline checks for production config and migration manifest."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("ops",Path(__file__).with_name("ops.py"))
ops=importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)
class ConfigTests(unittest.TestCase):
    def test_missing_config_never_regenerates_existing_volume(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)
            with patch.object(ops,"STATE",path),patch.object(ops,"ENV",path/"stack.env"),patch.object(ops,"run",return_value="order_postgres"):
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                self.assertFalse((path/"stack.env").exists())
    def test_config_is_private_and_preserves_secrets(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)
            with patch.object(ops,"STATE",path),patch.object(ops,"ENV",path/"stack.env"),patch.object(ops,"run",return_value=""):
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                before=(path/"stack.env").read_bytes()
                self.assertEqual((path/"stack.env").stat().st_mode&0o777,0o600)
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                self.assertEqual((path/"stack.env").read_bytes(),before)
    def test_migration_manifest_sorted(self):
        entries=ops.expected_schema()
        self.assertGreaterEqual(len(entries),6)
        self.assertEqual(entries,sorted(entries))
        for entry in entries:self.assertRegex(entry,r"^\d{14}_[a-z_]+:[0-9a-f]{64}$")
if __name__=="__main__":unittest.main()
