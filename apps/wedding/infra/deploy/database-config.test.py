"""Exercise the real resolver without Docker or production credentials."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("database-config.py")


def config():
    domains = ("auth", "order", "invitation", "media")
    postgres = {
        domain.upper() + "_DB_" + field: val
        for domain in domains
        for field, val in (("NAME", domain), ("USER", domain), ("PASSWORD", "owner-test"))
    }
    urls = {d: f"postgresql://{d}_runtime:{d}-test%21@wedding-postgres:5432/{d}" for d in domains}
    backend = {d.upper() + "_DATABASE_URL": urls[d] for d in domains}
    services = {
        "postgres": {"environment": postgres},
        "frontend": {"environment": backend},
        "worker": {"environment": {"DATABASE_URL": urls["media"]}},
    }
    return {"services": services}


class DatabaseConfigTest(unittest.TestCase):
    def read(self, cfg, domain, field="runtime"):
        return subprocess.run(
            [sys.executable, str(SCRIPT), domain, field],
            input=json.dumps(cfg), text=True, capture_output=True, check=False,
        )

    def test_all_domains_without_media_service(self):
        for domain in ("auth", "order", "invitation", "media"):
            with self.subTest(domain=domain):
                result = self.read(config(), domain)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout.strip(), domain + "-test!")

    def test_owner_values(self):
        for field, expected in (("NAME", "media"), ("USER", "media"), ("PASSWORD", "owner-test")):
            result = self.read(config(), "media", field)
            self.assertEqual(result.returncode, 0)
            self.assertEqual(result.stdout.strip(), expected)

    def test_worker_mismatch_fails_without_leak(self):
        cfg = config()
        cfg["services"]["worker"]["environment"]["DATABASE_URL"] = "different"
        result = self.read(cfg, "media")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertNotIn("different", result.stderr)
        self.assertNotIn("media-test", result.stderr)

    def test_missing_mapping_fails_without_leak(self):
        cfg = config()
        del cfg["services"]["frontend"]["environment"]["MEDIA_DATABASE_URL"]
        result = self.read(cfg, "media")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertNotIn("media-test", result.stderr)

    def test_wrong_role_or_database_fails(self):
        for wrong in ("postgresql://auth_runtime:test@wedding-postgres:5432/media",
                      "postgresql://media_runtime:test@wedding-postgres:5432/auth"):
            cfg = config()
            cfg["services"]["frontend"]["environment"]["MEDIA_DATABASE_URL"] = wrong
            cfg["services"]["worker"]["environment"]["DATABASE_URL"] = wrong
            result = self.read(cfg, "media")
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, "")


if __name__ == "__main__":
    unittest.main()
