import unittest
from proxy_reconfigure import candidate_values, replace_env

class ProxyReconfigureTest(unittest.TestCase):
    def test_only_proxy_changes(self):
        values = {"IDENTITY_DB_PASSWORD": "unchanged", "IDENTITY_PROXY_TRUSTED_ADDRESSES": "127.0.0.1"}
        self.assertEqual(candidate_values(values, "172.20.0.3"), {**values, "IDENTITY_PROXY_TRUSTED_ADDRESSES": "172.20.0.3"})
        self.assertEqual(values["IDENTITY_PROXY_TRUSTED_ADDRESSES"], "127.0.0.1")
    def test_replace_only_exact_key(self):
        data = "IDENTITY_DB_PASSWORD=unchanged\nIDENTITY_PROXY_TRUSTED_ADDRESSES=127.0.0.1\n"
        self.assertEqual(replace_env(data, "127.0.0.1", "172.20.0.3"), data.replace("127.0.0.1", "172.20.0.3"))
        with self.assertRaises(SystemExit):
            replace_env(data, "127.0.0.2", "172.20.0.3")
        with self.assertRaises(SystemExit):
            replace_env(data + data, "127.0.0.1", "172.20.0.3")
