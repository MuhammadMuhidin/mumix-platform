import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from monitoring import event, notify

class NotificationTest(unittest.TestCase):
    def test_failed_delivery_retries_then_deduplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"telegram.json").write_text("{}")
            row=event("cash","backup","failed")
            with patch("monitoring.telegram", side_effect=[RuntimeError(),None,None]) as send:
                notify(root,row)
                notify(root,row)
                notify(root,row)
                self.assertEqual(send.call_count,2)
                notify(root,event("cash","backup","ok"))
                self.assertEqual(send.call_count,3)
