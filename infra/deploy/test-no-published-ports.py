"""Regression tests for the production ingress policy."""
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("guard", Path(__file__).with_name("no-published-ports.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class NoPublishedPorts(unittest.TestCase):
    def test_internal_ports_and_empty_reset_allowed(self):
        guard.validate({"services": {"frontend": {"expose": ["3000"], "ports": []},
                                     "postgres": {"networks": ["private"]}}})

    def test_any_host_binding_rejected(self):
        for port in ("127.0.0.1:3140:3000", "0.0.0.0:3000:3000", "3000",
                     {"target": 3000, "published": "3140", "host_ip": "127.0.0.1"}):
            with self.subTest(port=port), self.assertRaisesRegex(SystemExit, "Published Ports"):
                guard.validate({"services": {"frontend": {}, "postgres": {"ports": [port]}}})

    def test_host_network_and_publish_all_rejected(self):
        for service in ({"network_mode": "host"}, {"publish_all_ports": True}):
            with self.subTest(service=service), self.assertRaises(SystemExit):
                guard.validate({"services": {"frontend": service}})

    def test_invalid_model_rejected(self):
        for model in ({}, {"services": {}}, {"services": {"frontend": None}}):
            with self.subTest(model=model), self.assertRaises(SystemExit):
                guard.validate(model)

    def test_production_overlays_reset_development_port_mapping(self):
        for product in ("order", "booking", "cash"):
            with self.subTest(product=product):
                overlay = (ROOT / "apps" / product / "docker-compose.prod.yml").read_text()
                self.assertIn("    ports: !reset []", overlay)
                self.assertIn("aliases: [" + product + "-frontend]", overlay)
                base = (ROOT / "apps" / product / "docker-compose.yml").read_text()
                self.assertIn("127.0.0.1:", base)


if __name__ == "__main__":
    unittest.main()
