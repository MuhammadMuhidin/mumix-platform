"""Verify the SMTP operator contract using disposable files and Compose models."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("smtp_config", Path(__file__).with_name("smtp-config.py"))
SMTP = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SMTP)


class SmtpConfigurationTests(unittest.TestCase):
    def setUp(self):
        temporary = self.enterContext(tempfile.TemporaryDirectory())
        self.directory = Path(temporary)
        self.central = self.directory / ".env.smtp"
        self.enterContext(patch.multiple(SMTP, ROOT=self.directory, CONFIG=self.central))
        self.password = "syntheticfixture"
        SMTP.write_private(self.central, SMTP.FIXED | {"SMTP_PASSWORD": self.password})
        for index, product in enumerate(SMTP.RUNTIMES, start=1):
            SMTP.write_private(self.directory / f".env.smtp.{product}", {"SMTP_OUTBOX_KEY": f"{index:064x}"})

    def test_private_files_and_independent_keys(self):
        SMTP.validate()
        with self.subTest("unsafe mode"):
            self.central.chmod(0o640)
            with self.assertRaises(ValueError):
                SMTP.validate()
            self.central.chmod(0o600)
        with self.subTest("reused key"):
            SMTP.write_private(self.directory / ".env.smtp.cash", {"SMTP_OUTBOX_KEY": f"{1:064x}"})
            with self.assertRaises(ValueError):
                SMTP.validate()
        with self.subTest("symlink"):
            real = self.directory / "real"
            self.central.rename(real)
            self.central.symlink_to(real)
            with self.assertRaises(OSError):
                SMTP.load()

    def test_validate_failure_does_not_print_secrets(self):
        self.central.chmod(0o640)
        error = io.StringIO()
        with patch.object(SMTP.sys, "argv", ["smtp-config.py", "validate"]), contextlib.redirect_stderr(error):
            self.assertEqual(SMTP.main(), 1)
        self.assertIn("izin file 0600", error.getvalue())
        self.assertNotIn(self.password, error.getvalue())

    def test_runtime_verification_executes_in_only_the_selected_container(self):
        stdout = io.StringIO()
        source = (ROOT / "packages/shared-smtp/index.mjs").read_bytes()
        with (patch.object(SMTP.Path, "read_bytes", return_value=source),
              patch.object(SMTP.subprocess, "run") as docker, contextlib.redirect_stdout(stdout)):
            SMTP.verify_runtime("booking", "operator@example.test", SMTP.load())
        command, options = docker.call_args
        self.assertEqual(command[0], ["docker", "exec", "-i", "booking-frontend", "/usr/local/bin/node", "--input-type=module"])
        self.assertFalse(self.password in options["input"], "Operator script exposes the SMTP App Password")
        self.assertIn("operator@example.test", options["input"])
        self.assertNotIn("operator@example.test", stdout.getvalue())
        self.assertEqual(options["stderr"], subprocess.DEVNULL)
        self.assertIn("server email menerima", stdout.getvalue())

    def test_compose_service_scope_and_redacted_model(self):
        for index, product in enumerate(SMTP.RUNTIMES, start=1):
            with self.subTest(product=product):
                app = ROOT / "apps" / product
                files = ["docker-compose.yml"]
                if product == "cash":
                    files.append("docker-compose.runtime.yml")
                if product != "wedding":
                    files.append("docker-compose.prod.yml")
                args = ["docker", "compose", "--env-file", "/dev/null", "-p", product, "--profile", "*"]
                env = {"PATH": os.environ["PATH"], "MUMIX_SMTP_DIRECTORY": str(self.directory),
                       "COMPOSE_PROJECT_NAME": product}
                for name in files:
                    args.extend(["-f", name])
                    env.update(dict.fromkeys(re.findall(r"\$\{([A-Z_]+):\?", (app / name).read_text()), "1"))
                args.extend(["config", "--format", "json"])
                service = "core" if product == "wedding" else "frontend"
                model = json.loads(subprocess.check_output(args, cwd=app, env=env))
                for name, definition in model["services"].items():
                    settings = definition.get("environment", {})
                    self.assertEqual("SMTP_PASSWORD" in settings, name == service)
                    self.assertEqual("SMTP_OUTBOX_KEY" in settings, name == service)
                    if name == service:
                        self.assertTrue(settings["SMTP_PASSWORD"] == self.password)
                        self.assertTrue(settings["SMTP_OUTBOX_KEY"] == f"{index:064x}")
                if product == "wedding":
                    self.assertNotIn("proxy", model["services"]["core"]["networks"])
                    self.assertFalse(model["networks"]["smtp_egress"].get("internal", False))
                    self.assertEqual([name for name, definition in model["services"].items()
                                      if "smtp_egress" in definition.get("networks", {})], ["core"])
                del env["MUMIX_SMTP_DIRECTORY"]
                redacted = subprocess.check_output(args, cwd=app, env=env, text=True)
                self.assertFalse(self.password in redacted, "Diagnostic output contains the SMTP App Password")
                self.assertFalse("SMTP_PASSWORD" in redacted, "Diagnostic model resolves the SMTP environment file")
                self.assertFalse("SMTP_OUTBOX_KEY" in redacted, "Diagnostic model resolves the product outbox key")


if __name__ == "__main__":
    unittest.main()
