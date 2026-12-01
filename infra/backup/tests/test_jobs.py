import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from jobs import Retryable, Overloaded, run_serial
from retention import Entry, expired


class JobsTest(unittest.TestCase):
    def test_serial_and_retry(self):
        calls = []
        def job(product):
            calls.append(product)
            if product == "cash" and calls.count("cash") < 3:
                raise Retryable()
            if product == "order":
                raise Overloaded()
            if product == "booking":
                raise ValueError("secret")
        result = run_serial(("cash", "order", "booking", "wedding"), job, pause=lambda _: None)
        self.assertEqual(calls, ["cash", "cash", "cash", "order", "booking", "wedding"])
        self.assertEqual([r["state"] for r in result.values()], ["ok", "deferred", "failed", "ok"])

    def test_retention(self):
        now = datetime.now(timezone.utc)
        def e(char, days, kind="daily", verified=True, pinned=False):
            return Entry(char * 64 + ".gpg", now - timedelta(days=days), kind, verified, pinned)
        old, recent, premig, pinned, bad, newest = (
            e("a", 8), e("b", 6), e("c", 29, "pre-migration"), e("d", 50, pinned=True),
            e("e", 90, verified=False), e("f", 0))
        entries = [old, recent, premig, pinned, bad, newest]
        self.assertEqual(expired(entries, now, newest.archive), (old.archive,))
        self.assertEqual(expired(entries, now, bad.archive), ())
        self.assertEqual(expired([old], now, old.archive), ())


if __name__ == "__main__":
    unittest.main()
