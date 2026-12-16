from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import operator_config as config


class ConfigContract(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / ".env"

    def write(self, content):
        self.path.write_text(content)
        self.path.chmod(0o600)

    def test_private_and_duplicate(self):
        self.write("FRONTEND_CPUS=0.5\n")
        self.assertEqual(config.read(self.path), {"FRONTEND_CPUS": "0.5"})
        self.path.chmod(0o644)
        with self.assertRaises(SystemExit):
            config.read(self.path)
        self.write("FRONTEND_CPUS=0.5\nFRONTEND_CPUS=1\n")
        with self.assertRaises(SystemExit):
            config.read(self.path)

    def test_resource_alias(self):
        aliases = {"FRONTEND_CPUS": "APP_CPUS"}
        for values in ({"FRONTEND_CPUS": "1"}, {"APP_CPUS": "1"},
                       {"FRONTEND_CPUS": "1", "APP_CPUS": ""},
                       {"FRONTEND_CPUS": "", "APP_CPUS": "1"},
                       {"FRONTEND_CPUS": "1", "APP_CPUS": "1"}):
            config.normalize_resources(values, aliases)
            self.assertEqual(values, {"APP_CPUS": "1"})
        with self.assertRaises(SystemExit):
            config.normalize_resources({"FRONTEND_CPUS": "1", "APP_CPUS": "2"}, aliases)

    def test_legacy_port_alias(self):
        for values in ({"APP_PORT": "3140"}, {"ORDER_PORT": "3140"},
                       {"APP_PORT": "3140", "ORDER_PORT": "3140"}):
            config.normalize_resources(values, {"APP_PORT": "ORDER_PORT"})
            self.assertEqual(values, {"ORDER_PORT": "3140"})
        with self.assertRaises(SystemExit):
            config.normalize_resources({"APP_PORT": "3140", "ORDER_PORT": "3150"},
                                       {"APP_PORT": "ORDER_PORT"})

    def test_resource_budget(self):
        for value in ("0.5", "1", "12.25"):
            self.assertTrue(config.valid_cpu(value))
        for value in ("0", "-1", "nan", "inf", "1e3"):
            self.assertFalse(config.valid_cpu(value))
        for value in ("128m", "128M", "1g", "1G"):
            self.assertTrue(config.valid_memory(value))
        for value in ("0m", "128", "-1g"):
            self.assertFalse(config.valid_memory(value))

    def test_lock_fails_without_wait(self):
        with patch.object(config.fcntl, "flock", side_effect=BlockingIOError):
            with self.assertRaisesRegex(SystemExit, "Operasi lain masih berjalan"):
                config.lock_exclusive(None)


if __name__ == "__main__":
    unittest.main()
