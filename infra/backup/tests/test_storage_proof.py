import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from storage_proof import credentials, probe_path, verify_runtime
from role_proof import role_credentials, verify_runtime_roles

class StorageProofTest(unittest.TestCase):
    def test_scope(self):
        token = "a" * 32
        self.assertEqual(probe_path("booking", token), token + "/" + token + ".webp")
        self.assertIn("/receipts/", probe_path("cash", token))
        self.assertIn("/menu/", probe_path("order", token))
        self.assertEqual(credentials("booking", {"STORAGE_PASSWORD": "fixture"}), ("booking-app", "fixture"))
        with self.assertRaises(ValueError):
            probe_path("order", "../bad")

    def test_reject_production_storage(self):
        def inspect(docker, cid):
            return {"Config": {"Labels": {"com.docker.compose.project": "cash"}}, "HostConfig": {"NetworkMode": "none"}}
        with self.assertRaises(ValueError):
            verify_runtime(lambda *args, **kwargs: self.fail("Docker invoked"), "cash", "a" * 64, "bucket", {}, inspect)

    def test_roles(self):
        env = {k + "_PASSWORD": k for k in ("MIGRATOR", "CONTROL", "TENANT", "PUBLIC", "RUNTIME")}
        self.assertEqual([r for r,_ in role_credentials("cash", env)], ["cash_migrator", "cash_control", "cash_tenant", "cash_public"])
        self.assertEqual([r for r,_ in role_credentials("booking", env)], ["booking_migrator", "booking_runtime"])
