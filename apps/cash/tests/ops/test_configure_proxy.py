"""Fresh Cash configuration uses shared ingress only for production."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[2] / "infra" / "configure.py"


class ConfigureProxyTest(unittest.TestCase):
    def test_fresh_production_and_isolated_projects(self):
        with tempfile.TemporaryDirectory() as root:
            env = dict(os.environ, CASH_STATE_ROOT=root)
            for project, expected in (("cash", "proxy"), ("cash-drill-test", ""), ("cash-restore-test", "")):
                with self.subTest(project=project):
                    subprocess.run([sys.executable, str(SCRIPT), project], env=env,
                                   check=True, capture_output=True, text=True)
                    path = Path(root) / project / "stack.env"
                    settings = dict(line.split("=", 1) for line in path.read_text().splitlines())
                    self.assertEqual(settings["PROXY_NETWORK"], expected)
                    self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_existing_config_not_overwritten(self):
        with tempfile.TemporaryDirectory() as root:
            env = dict(os.environ, CASH_STATE_ROOT=root)
            command = [sys.executable, str(SCRIPT), "cash"]
            subprocess.run(command, env=env, check=True, capture_output=True)
            path = Path(root) / "cash" / "stack.env"
            path.write_text(path.read_text().replace("PROXY_NETWORK=proxy", "PROXY_NETWORK=custom-proxy"))
            original = path.read_bytes()
            result = subprocess.run(command, env=env, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(path.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
