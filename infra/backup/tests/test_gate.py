import hashlib
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gate import plan, protect


class GateTest(unittest.TestCase):
    def test_exact_prefix_and_rehearsal(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "one"
            p.write_text("SELECT 1;")
            first = hashlib.sha256(p.read_bytes()).hexdigest()
            q = Path(tmp) / "two"
            q.write_text("SELECT 2;")
            second = hashlib.sha256(q.read_bytes()).hexdigest()
            applied = {"001": first}
            files = {"001": p, "002": q}
            rev = "b" * 40
            old = "a" * 40
            high = plan("booking", rev, applied, files, {})
            self.assertTrue(high.needs_rehearsal)
            self.assertFalse(plan("booking", rev, applied, {"001": p}, {}).needs_backup)
            normal = plan("booking", rev, applied, files, {"002": {"sha256": second, "risk": "normal"}})
            self.assertFalse(normal.needs_rehearsal)
            data = b"synthetic archive"
            checksum = hashlib.sha256(data).hexdigest()
            archive = Path(tmp) / (checksum + ".gpg")
            archive.write_bytes(data)
            archive.chmod(0o600)
            proof = {"product": "booking", "revision": old, "schema": applied, "archive_sha256": checksum}
            self.assertEqual(protect(normal, old, lambda: archive, lambda _: proof), archive)
            with self.assertRaises(ValueError):
                protect(high, old, lambda: archive, lambda _: proof)
            self.assertEqual(protect(high, old, lambda: archive, lambda _: proof,
                                     lambda _, __: {"product": "booking", "revision": rev,
                                                     "schema": {"001": first, "002": second},
                                                     "archive_sha256": checksum,
                                                     "result": "rehearsal-verified"}), archive)
            p.write_text("SELECT 3;")
            with self.assertRaises(ValueError):
                plan("booking", rev, applied, files, {})


if __name__ == "__main__":
    unittest.main()
