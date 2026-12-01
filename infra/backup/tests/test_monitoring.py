import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from monitoring import event, record, status, validate_event


class MonitoringTest(unittest.TestCase):
    def test_status_sanitized(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            row = event("cash", "backup", "failed")
            record(directory, row)
            self.assertEqual(status(directory), [row])
            path = directory / "cash-backup.json"
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            with self.assertRaises(ValueError):
                validate_event({**row, "secret": "fixture"})
            with self.assertRaises(ValueError):
                event("cash", "backup", "unexpected secret")

if __name__ == "__main__":
    unittest.main()
