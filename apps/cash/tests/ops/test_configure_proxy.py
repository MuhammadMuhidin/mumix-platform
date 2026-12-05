"""Production config location, isolation and no secret regeneration."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


class ConfigureProxyTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.product = self.root / "checkout" / "apps" / "cash"
        self.product.mkdir(parents=True)
        (self.product / "infra").mkdir()
        self.script = self.product / "infra" / "configure.py"
        shutil.copyfile(ROOT / "infra" / "configure.py", self.script)
        shutil.copyfile(ROOT / "infra" / "state_paths.py", self.product / "infra" / "state_paths.py")
        self.state = self.root / "state"
        self.env = dict(os.environ, CASH_STATE_ROOT=str(self.state))

    def generate(self, project, check=True):
        return subprocess.run([sys.executable, str(self.script), project],
                              cwd=self.product, env=self.env, check=check,
                              capture_output=True, text=True)

    def test_fresh_production_and_isolated_projects(self):
        for project in ("cash", "cash-drill-test", "cash-restore-test"):
            with self.subTest(project=project):
                self.generate(project)
                path = self.product / ".env" if project == "cash" else self.state / project / "stack.env"
                settings = dict(line.split("=", 1) for line in path.read_text().splitlines())
                self.assertNotIn("PROXY_NETWORK", settings)
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                template = dict(line.split("=", 1) for line in (ROOT / ".env.example").read_text().splitlines()
                                if line and not line.startswith("#"))
                # Isolated drill/restore projects use legacy resource names.
                if project != "cash":
                    aliases = {"FRONTEND": "APP", "POSTGRES": "DB", "MINIO": "STORAGE"}
                    for canonical, legacy in aliases.items():
                        for measure in ("CPUS", "MEMORY"):
                            template[f"{legacy}_{measure}"] = template.pop(f"{canonical}_{measure}")
                self.assertEqual(set(settings), set(template))
                self.assertEqual(len(settings["POSTGRES_PASSWORD"]), 64)
        self.assertFalse((self.state / "cash" / "stack.env").exists())

    def test_existing_config_not_overwritten(self):
        self.generate("cash")
        path = self.product / ".env"
        original = path.read_bytes()
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertEqual(path.read_bytes(), original)

    def test_legacy_state_requires_explicit_copy(self):
        old = self.state / "cash" / "stack.env"
        old.parent.mkdir(parents=True)
        old.write_text("# synthetic legacy configuration\n")
        old.chmod(0o600)
        original = old.read_bytes()
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertFalse((self.product / ".env").exists())
        self.assertEqual(old.read_bytes(), original)

    def test_symlink_not_overwritten(self):
        target = self.root / "outside"
        (self.product / ".env").symlink_to(target)
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertFalse(target.exists())


if __name__ == "__main__":
    unittest.main()
