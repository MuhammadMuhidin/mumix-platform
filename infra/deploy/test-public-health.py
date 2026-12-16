"""All production products share one fail-closed public verification contract."""
import subprocess
import unittest
from unittest.mock import patch

import public_health as health


class PublicHealthTests(unittest.TestCase):
    def fixture(self, stdout, code=0):
        return subprocess.CompletedProcess([], code, stdout, "")

    def test_internal_probe_contract(self):
        for product in ("order", "booking", "cash", "kos", "laundry", "absen"):
            with self.subTest(product=product):
                js = health.internal_probe(product)
                for part in ("/api/health/ready", "r.status!==200", "await r.json()",
                             "redirect:'manual'", "AbortSignal.timeout(25000)"):
                    self.assertIn(part, js)
                self.assertIn('p?.ok!==true' if product in ("booking", "kos", "laundry", "absen") else 'p?.status!=="ok"', js)
        with self.assertRaises(ValueError):
            health.internal_probe("landing")

    def test_all_products_and_homepage(self):
        for product, (domain, route, expected) in health.HEALTH.items():
            with self.subTest(product=product):
                body = '{"ok":true}' if product in ("booking", "kos", "laundry", "absen") else '{"status":"ok"}'
                responses = [self.fixture(body + "\n200" if expected else "200"), self.fixture("200")]
                with patch.object(health.subprocess, "run", side_effect=responses) as run:
                    health.verify(product)
                self.assertEqual([call.args[0][-1] for call in run.call_args_list],
                                 [f"https://{domain}.mumix.biz.id{route}", f"https://{domain}.mumix.biz.id/"])
                for call in run.call_args_list:
                    args = call.args[0]
                    self.assertEqual(args[:4], ["curl", "--disable", "--proto", "=https"])
                    self.assertFalse(set(args) & {"--insecure", "-k", "--location", "-L", "--user-agent", "-A"})

    def test_rejects_redirect_and_wrong_health_payload(self):
        for product in health.HEALTH:
            expected = health.HEALTH[product][2]
            redirect = "{}\n302" if expected else "302"
            with self.subTest(product=product):
                self.assertFalse(health.probe(product, run=lambda *a, **k: self.fixture(redirect))["ok"])
        for product in ("order", "booking", "cash", "kos", "laundry", "absen"):
            for body in ("<html>challenge</html>", "[]", "{}", '{"ok":1}', '{"status":"unavailable"}'):
                with self.subTest(product=product, body=body):
                    self.assertFalse(health.probe(product, run=lambda *a, **k: self.fixture(body+"\n200"))["ok"])

    def test_transport_failure(self):
        for code in (6, 28, 60):
            result = health.probe("booking", run=lambda *a, **k: self.fixture("", code))
            self.assertFalse(result["ok"])
            self.assertIsNone(result["http"])

    def test_homepage_failure_propagates(self):
        with patch.object(health.subprocess, "run", side_effect=[self.fixture('{"ok":true}\n200'), self.fixture("503")]):
            with self.assertRaisesRegex(SystemExit, "HTTP 503"):
                health.verify("booking")


if __name__ == "__main__":
    unittest.main()
