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
                path = self.state / project / "stack.env"
                settings = dict(line.split("=", 1) for line in path.read_text().splitlines())
                self.assertNotIn("PROXY_NETWORK", settings)
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                template = dict(line.split("=", 1) for line in (ROOT / ".env.example").read_text().splitlines()
                                if line and not line.startswith("#"))
                aliases = {f"{service}_{measure}" for service in ("APP", "DB", "STORAGE") for measure in ("CPUS", "MEMORY")}
                self.assertEqual(set(settings), set(template) | aliases)
                self.assertTrue(all(settings[key] == "" for key in aliases))
                self.assertEqual(len(settings["POSTGRES_PASSWORD"]), 64)
        self.assertFalse((self.product / ".env").exists())
        self.assertNotEqual((self.state / "cash" / "stack.env").read_bytes(),
                            (self.state / "cash-drill-test" / "stack.env").read_bytes())

    def test_existing_config_not_overwritten(self):
        self.generate("cash")
        path = self.state / "cash" / "stack.env"
        original = path.read_bytes()
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertEqual(path.read_bytes(), original)

    def test_default_production_configuration_and_legacy_guard(self):
        # Redirect the legacy-state probe inside the disposable checkout.
        state_paths = self.product / "infra" / "state_paths.py"
        state_paths.write_text(state_paths.read_text().replace(
            'Path("/var/lib/mumix-cash")', f'Path({str(self.root / "legacy")!r})'))
        env = dict(self.env)
        env.pop("CASH_STATE_ROOT")
        def generate():
            return subprocess.run([sys.executable, str(self.script), "cash"],
                                  cwd=self.product, env=env, capture_output=True, text=True)
        first = generate()
        self.assertEqual(first.returncode, 0, first.stderr)
        path = self.product / ".env"
        original = path.read_bytes()
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertFalse((self.product / ".state" / "cash" / "stack.env").exists())
        self.assertNotEqual(generate().returncode, 0)
        self.assertEqual(path.read_bytes(), original)
        path.unlink()
        legacy = self.product / ".state" / "cash" / "stack.env"
        legacy.write_bytes(original)
        self.assertNotEqual(generate().returncode, 0)
        self.assertFalse(path.exists())
        self.assertEqual(legacy.read_bytes(), original)
        legacy.unlink()
        target = self.root / "outside-production"
        path.symlink_to(target)
        self.assertNotEqual(generate().returncode, 0)
        self.assertFalse(target.exists())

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
        directory = self.state / "cash"
        directory.mkdir(parents=True, mode=0o700)
        self.state.chmod(0o700)
        (directory / "stack.env").symlink_to(target)
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertFalse(target.exists())


if __name__ == "__main__":
    unittest.main()
