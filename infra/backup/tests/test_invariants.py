import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from invariants import identifier, references

class InvariantsTest(unittest.TestCase):
    def test_identifier(self):
        self.assertEqual(identifier('a"b'), '"a""b"')
        with self.assertRaises(ValueError):
            identifier("a\x00b")
    def test_order(self):
        references("order", lambda _: "tenant/menu/photo", {"tenant/menu/photo": "digest"})
        with self.assertRaises(ValueError):
            references("order", lambda _: "missing", {})
    def test_booking(self):
        def query(sql):
            self.assertNotIn("content_sha", sql)
            return "proof"
        references("booking", query, {"proof": "webp-digest"})
        with self.assertRaises(ValueError):
            references("booking", query, {})
    def test_cash(self):
        def query(sql):
            if "to_regclass" in sql:
                return "exists"
            if "payment_integrity" in sql:
                return "1"
            return ""
        with self.assertRaises(ValueError):
            references("cash", query, {})
