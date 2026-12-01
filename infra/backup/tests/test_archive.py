import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from archive import key_setup, open_verified, private_dir, publish


@unittest.skipUnless(shutil.which("gpg"), "GPG required")
class ArchiveTest(unittest.TestCase):
    def test_roundtrip_and_product_isolation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            keys = private_dir(root / "keys")
            key = keys / "cash"
            key_setup(key)
            original = key.read_bytes()
            key_setup(key)
            self.assertEqual(key.read_bytes(), original)
            payload = private_dir(root / "payload")
            (payload / "database.dump").write_bytes(b"synthetic data")
            (payload / "database.dump").chmod(0o600)
            dest = private_dir(root / "archives")
            result = publish("cash", payload, {"revision": "fixture"}, key, dest)
            self.assertEqual(result.stat().st_mode & 0o777, 0o600)
            with open_verified(result, key, dest, "cash") as (restored, manifest):
                self.assertEqual((restored / "database.dump").read_bytes(), b"synthetic data")
                self.assertEqual(manifest["product"], "cash")
            with self.assertRaises(ValueError):
                with open_verified(result, key, dest, "order"):
                    pass
            with result.open("ab") as stream:
                stream.write(b"tamper")
            with self.assertRaises(ValueError):
                with open_verified(result, key, dest, "cash"):
                    pass

    def test_reject_symlink_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "real").write_text("secret")
            (root / "key").symlink_to(root / "real")
            with self.assertRaises(ValueError):
                key_setup(root / "key")


if __name__ == "__main__":
    unittest.main()
