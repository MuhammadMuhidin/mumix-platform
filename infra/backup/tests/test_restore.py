import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from restore import verify_history


class RestoreTest(unittest.TestCase):
    def test_booking_history(self):
        verify_history("booking", {"001.sql": "abc"}, lambda _: '{"001.sql":"abc"}')
        with self.assertRaises(ValueError):
            verify_history("booking", {}, lambda _: '{"001.sql":"abc"}')

    def test_failed_prisma_history(self):
        with self.assertRaises(ValueError):
            verify_history("cash", [], lambda _: "1")

    def test_order_history(self):
        verify_history("order", ["migration:abc"], lambda sql: "0" if "count(*)" in sql else "migration:abc")


if __name__ == "__main__":
    unittest.main()
