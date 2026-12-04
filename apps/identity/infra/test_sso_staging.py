import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sso_staging as s

class SsoStagingTests(unittest.TestCase):
    def test_only_sso_settings_change(self):
        original = "# private\nDB_PASSWORD=unchanged\nADMIN_SSO_ENABLED=0\n"
        result = s.set_sso(original, {"secret":"a"*64,"state":"b"*64})
        self.assertEqual(s.settings(result), {"DB_PASSWORD":"unchanged","ADMIN_SSO_ENABLED":"1",
                         "ADMIN_SSO_CLIENT_SECRET":"a"*64,"ADMIN_SSO_STATE_KEY":"b"*64})
        self.assertEqual(s.set_sso(result, {"secret":"a"*64,"state":"b"*64}), result)
        with self.assertRaises(RuntimeError):
            s.settings("ADMIN_SSO_ENABLED=0\nADMIN_SSO_ENABLED=1\n")

    def test_private_fixture_only_synthetic(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fixture.json"
            data = {"admin":{"username":"mumix-admin","password":"a"*24,"totp":"A"*32}}
            path.write_text(json.dumps(data))
            path.chmod(0o600)
            with self.assertRaises(RuntimeError):
                s.fixture(path)

    def test_local_tls_only_loopback(self):
        import ssl
        conn=s.LocalTLS("auth.mumix.biz.id",8443,ssl.create_default_context())
        with patch("sso_staging.socket.create_connection",side_effect=OSError) as connect:
            with self.assertRaises(OSError):
                conn.connect()
            connect.assert_called_once_with(("127.0.0.1",8443),timeout=15)
