import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from migration import normalize, native_schema

class MigrationTest(unittest.TestCase):
    def test_native_roundtrip(self):
        mapping = {"a": "1"*64, "b": "2"*64}
        for p in ("booking", "order", "cash"):
            self.assertEqual(normalize(p, native_schema(p, mapping)), mapping)
    def test_duplicate(self):
        with self.assertRaises(ValueError):
            normalize("order", ["one:" + "1"*64, "one:" + "2"*64])
