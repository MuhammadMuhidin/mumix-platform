import hashlib
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from risk import classify


class RiskTest(unittest.TestCase):
    def test_review_and_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "migration.sql"
            p.write_text("SELECT 1;")
            digest = hashlib.sha256(p.read_bytes()).hexdigest()
            self.assertEqual(classify({"a": p}, {}), "high")
            self.assertEqual(classify({"a": p}, {"a": {"risk": "normal", "sha256": digest}}), "normal")
            self.assertEqual(classify({"a": p, "b": p}, {"a": {"risk": "normal", "sha256": digest}}), "high")
            self.assertEqual(classify({"a": p, "b": p}, {"a": {"risk": "destructive", "sha256": digest}}), "destructive")
            p.write_text("SELECT 2;")
            with self.assertRaises(ValueError):
                classify({"a": p}, {"a": {"risk": "normal", "sha256": digest}})


if __name__ == "__main__":
    unittest.main()
