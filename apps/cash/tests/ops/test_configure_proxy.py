"""Production config location, isolation and no secret regeneration."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[4]


class ConfigureProxyTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        checkout = self.root / "checkout"
        self.product = checkout / "apps" / "cash"
        self.product.mkdir(parents=True)
        shared = checkout / "infra" / "deploy"
        shared.mkdir(parents=True)
        for name in ("operator_state.py", "operator_config.py"):
            shutil.copyfile(ROOT / "infra" / "deploy" / name, shared / name)
        (self.product / "infra").mkdir()
        self.script = self.product / "infra" / "configure.py"
        shutil.copyfile(ROOT / "apps" / "cash" / "infra" / "configure.py", self.script)
        shutil.copyfile(ROOT / "apps" / "cash" / "infra" / "state_paths.py", self.product / "infra" / "state_paths.py")
        self.state = self.product / ".state"
        self.legacy = self.root / "legacy"
        self.env = dict(os.environ)
        self.env.pop("CASH_STATE_ROOT", None)
        self.env.pop("MUMIX_BOOTSTRAP_PLAN", None)

    def generate(self, project, check=True, state_override=None):
        # Exercise the actual production path in a private checkout, without
        # consulting the host's legacy state or enabling the fixture override.
        env = self.env.copy()
        if state_override is not None:
            env["CASH_STATE_ROOT"] = str(state_override)
        bootstrap = (
            "import runpy, sys; from pathlib import Path; "
            "sys.path.insert(0, str(Path(sys.argv[1]).parent)); "
            "import state_paths; state_paths.LEGACY_ROOT = Path(sys.argv[2]); "
            "sys.argv = [sys.argv[1], sys.argv[3]]; "
            "runpy.run_path(sys.argv[0], run_name='__main__')"
        )
        return subprocess.run([sys.executable, "-c", bootstrap, str(self.script),
                               str(self.legacy), project],
                              cwd=self.product, env=env, check=check,
                              capture_output=True, text=True)

    def test_fresh_production_and_isolated_projects(self):
        for project in ("cash", "cash-drill-test", "cash-restore-test"):
            with self.subTest(project=project):
                self.generate(project)
                path = self.product / ".env" if project == "cash" else self.state / project / "stack.env"
                settings = dict(line.split("=", 1) for line in path.read_text().splitlines())
                self.assertNotIn("PROXY_NETWORK", settings)
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                template = dict(line.split("=", 1) for line in (ROOT / "apps" / "cash" / ".env.example").read_text().splitlines()
                                if line and not line.startswith("#"))
                self.assertEqual(set(settings), set(template))
                self.assertEqual(len(settings["POSTGRES_PASSWORD"]), 64)
        self.assertFalse((self.state / "cash" / "stack.env").exists())

    def test_fresh_bootstrap_plan_populates_resources(self):
        values = {f"{service}_{kind}": "0.5" if kind == "CPUS" else "256m"
                  for service in ("FRONTEND", "POSTGRES", "MINIO") for kind in ("CPUS", "MEMORY")}
        self.env["MUMIX_BOOTSTRAP_PLAN"] = json.dumps({"cash": dict(values, WHATSAPP_NUMBER="6281234567890")})
        self.generate("cash")
        path = self.product / ".env"
        settings = dict(line.split("=", 1) for line in path.read_text().splitlines())
        for key, value in values.items():
            self.assertEqual(settings[key], value)
        self.assertEqual(settings["WHATSAPP_NUMBER"], "6281234567890")
        for legacy in ("APP", "DB", "STORAGE"):
            for kind in ("CPUS", "MEMORY"):
                self.assertNotIn(f"{legacy}_{kind}", settings)
        original = path.read_bytes()
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertEqual(path.read_bytes(), original)

    def test_explicit_override_keeps_production_dotenv_untouched(self):
        self.generate("cash")
        production = self.product / ".env"
        original = production.read_bytes()
        override = self.root / "override"
        self.generate("cash", state_override=override)
        fixture = override / "cash" / "stack.env"
        self.assertTrue(fixture.is_file())
        self.assertEqual(fixture.stat().st_mode & 0o777, 0o600)
        self.assertNotEqual(fixture.read_bytes(), original)
        self.assertNotEqual(self.generate("cash", check=False, state_override=override).returncode, 0)
        self.assertEqual(production.read_bytes(), original)

    def test_override_symlink_not_overwritten(self):
        override = self.root / "override"
        directory = override / "cash"
        directory.mkdir(mode=0o700, parents=True)
        override.chmod(0o700)
        target = self.root / "outside"
        (directory / "stack.env").symlink_to(target)
        self.assertNotEqual(self.generate("cash", check=False, state_override=override).returncode, 0)
        self.assertFalse(target.exists())
        self.assertFalse((self.product / ".env").exists())

    def test_existing_config_not_overwritten(self):
        self.generate("cash")
        path = self.product / ".env"
        original = path.read_bytes()
        self.assertNotEqual(self.generate("cash", check=False).returncode, 0)
        self.assertEqual(path.read_bytes(), original)

    def test_legacy_state_requires_explicit_copy(self):
        old = self.state / "cash" / "stack.env"
        old.parent.mkdir(mode=0o700, parents=True)
        self.state.chmod(0o700)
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
