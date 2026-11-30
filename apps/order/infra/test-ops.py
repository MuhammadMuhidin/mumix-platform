"""Offline checks for production config and migration manifest."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("ops",Path(__file__).with_name("ops.py"))
ops=importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)
class ConfigTests(unittest.TestCase):
    def test_missing_config_never_regenerates_existing_volume(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)
            with patch.object(ops,"STATE",path),patch.object(ops,"ENV",path/"stack.env"),patch.object(ops,"run",return_value="order_postgres"):
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                self.assertFalse((path/"stack.env").exists())
    def test_config_is_private_and_preserves_secrets(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)
            with patch.object(ops,"STATE",path),patch.object(ops,"ENV",path/"stack.env"),patch.object(ops,"run",return_value=""):
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                before=(path/"stack.env").read_bytes()
                self.assertEqual((path/"stack.env").stat().st_mode&0o777,0o600)
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                self.assertEqual((path/"stack.env").read_bytes(),before)
    def test_migration_manifest_sorted(self):
        entries=ops.expected_schema()
        self.assertGreaterEqual(len(entries),6)
        self.assertEqual(entries,sorted(entries))
        for entry in entries:self.assertRegex(entry,r"^\d{14}_[a-z_]+:[0-9a-f]{64}$")
class ResumeTests(unittest.TestCase):
    old = "a"*40
    new = "b"*40
    pending = {"revision": old, "action": "deploy"}
    def test_initial_resume_same_schema(self):
        with patch.object(ops,"run") as run,patch.object(ops,"compose",return_value="") as compose,patch.object(ops,"database_schema",return_value=["migration"]),patch.object(ops,"expected_schema",return_value=["migration"]):
            ops.validate_initial_resume("deploy",self.new,None,self.pending)
            run.assert_called_once_with("git","merge-base","--is-ancestor",self.old,self.new)
            compose.assert_called_once_with(self.new,"ps","--status","running","-q","frontend",capture=True)
    def test_reject_active_release_or_wrong_action(self):
        for action,active,pending in [("deploy",{"revision":self.old},self.pending),("update",None,self.pending),("deploy",None,{"revision":self.old,"action":"update"}),("deploy",None,{"revision":"invalid","action":"deploy"})]:
            with self.assertRaises(SystemExit):
                ops.validate_initial_resume(action,self.new,active,pending)
    def test_reject_running_frontend(self):
        with patch.object(ops,"run"),patch.object(ops,"compose",return_value="container"),self.assertRaises(SystemExit):
            ops.validate_initial_resume("deploy",self.new,None,self.pending)
    def test_reject_schema_mismatch(self):
        with patch.object(ops,"run"),patch.object(ops,"compose",return_value=""),patch.object(ops,"database_schema",return_value=["FAILED:migration"]),patch.object(ops,"expected_schema",return_value=["migration"]),self.assertRaises(SystemExit):
            ops.validate_initial_resume("deploy",self.new,None,self.pending)
    def test_reject_unrelated_revision(self):
        with patch.object(ops,"run",side_effect=ops.subprocess.CalledProcessError(1,["git"])),self.assertRaises(ops.subprocess.CalledProcessError):
            ops.validate_initial_resume("deploy",self.new,None,self.pending)

class NetworkTests(unittest.TestCase):
    def test_runtime_and_provision_use_project_hostnames(self):
        compose=(ops.ROOT/"docker-compose.yml").read_text()
        self.assertNotIn("@postgres:5432",compose)
        self.assertNotIn("http://minio:9000",compose)
        self.assertEqual(compose.count("@${COMPOSE_PROJECT_NAME:-order}-postgres:5432"),3)
        self.assertIn("http://${COMPOSE_PROJECT_NAME:-order}-minio:9000",compose)
        self.assertIn("STORAGE_HOST: ${COMPOSE_PROJECT_NAME:-order}-minio",compose)
        script=(ops.ROOT/"infra/storage-init.sh").read_text()
        self.assertEqual(script.count("http://$STORAGE_HOST:9000"),2)
if __name__=="__main__":unittest.main()
