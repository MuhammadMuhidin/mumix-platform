import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
import subprocess

spec=importlib.util.spec_from_file_location("ops",Path(__file__).with_name("ops.py"))
ops=importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)

class BookingOps(unittest.TestCase):
    def test_prefix(self):
        expected={"0001.sql":"a","0002.sql":"b"}
        for good in ({},{"0001.sql":"a"},expected):
            ops.check_prefix(good,expected)
        for bad in ({"0002.sql":"b"},{"0001.sql":"x"},{"extra.sql":"x"}):
            with self.assertRaises(SystemExit): ops.check_prefix(bad,expected)
    def test_pending_compatible(self):
        pending={"action":"deploy","schema":{"a":"b"},"revision":"a"*40}
        with patch.object(ops,"run") as run:
            ops.pending_compatible(pending,"a"*40,"deploy",{"a":"b"})
            run.assert_not_called()
            ops.pending_compatible(pending,"b"*40,"deploy",{"a":"b"})
            run.assert_called_once_with(["git","merge-base","--is-ancestor","a"*40,"b"*40])
        for action,schema in (("update",{"a":"b"}),("deploy",{})):
            with self.assertRaises(SystemExit): ops.pending_compatible(pending,"b"*40,action,schema)
    def test_existing_admin_not_reset(self):
        with patch.object(ops,"sql",return_value="1"),patch("builtins.input") as ask,patch.object(ops,"compose") as compose:
            ops.admin("a"*40)
            ask.assert_not_called()
            compose.assert_not_called()
    def test_initial_admin_stdin(self):
        with patch.object(ops,"sql",return_value="0"),patch("builtins.input",return_value="fixture"),patch.object(ops.getpass,"getpass",return_value="synthetic-fixture"),patch.object(ops,"compose") as compose:
            ops.admin("a"*40)
            self.assertEqual(compose.call_args.kwargs["input"],"synthetic-fixture\n")
            self.assertNotIn("synthetic-fixture",compose.call_args.args)
    def test_failed_readiness_stops_frontend(self):
        record={"revision":"a"*40}
        with patch.object(ops,"compose") as compose,patch.object(ops,"verify_release",side_effect=SystemExit("bad")):
            with self.assertRaises(SystemExit): ops.start(record)
            compose.assert_called_with("stop","frontend",rev=record["revision"])
    def test_rollout_checks_schema_before_admin(self):
        with patch.object(ops,"revision","a"*40,create=True),patch.object(ops,"clean"),patch.object(ops,"schema",return_value={"a":"b"}),patch.object(ops,"build"),patch.object(ops,"checked_image",return_value="image"),patch.object(ops,"run"),patch.object(ops,"write") as write,patch.object(ops,"compose"),patch.object(ops,"applied_schema",side_effect=[{},{}]),patch.object(ops,"admin") as admin,patch.object(ops,"start") as start:
            with self.assertRaises(SystemExit): ops.rollout("deploy",None,None,Mock(),Mock())
            self.assertEqual(write.call_count,1)
            admin.assert_not_called()
            start.assert_not_called()

if __name__=="__main__": unittest.main()
