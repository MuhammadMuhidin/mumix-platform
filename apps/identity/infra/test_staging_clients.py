import json
import tempfile
import unittest
from pathlib import Path
import staging_clients as s

class StagingClientsTests(unittest.TestCase):
    def test_contract_and_drift(self):
        realm = json.loads((Path(__file__).resolve().parents[1] / "realm/mumix-admin-realm.json").read_text())
        for product in s.PRODUCTS:
            expected = next(c for c in realm["clients"] if c["clientId"] == "mumix-" + product)
            client = {**expected, "clientAuthenticatorType": "client-secret"}
            s.validate_client(client, expected, product)
            with self.assertRaises(SystemExit):
                s.validate_client({**client, "enabled": True}, expected, product)
            with self.assertRaises(SystemExit):
                s.validate_client({**client, "redirectUris": ["*"]}, expected, product)
            s.validate_scope([{"name": product + "-admin"}], product)
            with self.assertRaises(SystemExit):
                s.validate_scope([{"name": product + "-admin"}, {"name":"other-admin"}], product)

    def test_bundle_disabled_private_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "bundle"
            s.write_bundle(out, {"booking": {"secret": "x"*32, "state": "a"*64}})
            p = out / "booking.env"
            self.assertEqual(p.stat().st_mode & 0o777, 0o600)
            self.assertIn("ADMIN_SSO_ENABLED=0", p.read_text())
            with self.assertRaises(SystemExit):
                s.write_bundle(out, {})
