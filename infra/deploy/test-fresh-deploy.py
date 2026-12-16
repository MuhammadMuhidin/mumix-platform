from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
import tempfile
import os
import unittest
from unittest.mock import patch, call

import fresh_deploy as fresh
import operator_config


class FreshContract(unittest.TestCase):
    def test_capacity(self):
        plan = fresh.allocation(Decimal("4"), 15 * 1024**3)
        self.assertEqual(set(plan), set(fresh.PROJECTS))
        cpu = sum(Decimal(v) for p in plan.values() for k, v in p.items() if k.endswith("CPUS"))
        ram = sum(fresh.size(v) for p in plan.values() for k, v in p.items() if k.endswith("MEMORY"))
        self.assertLessEqual(cpu, Decimal("3.2"))
        self.assertLessEqual(ram, 15 * 1024**3 * 65 // 100)
        for p in fresh.BUSINESS:
            self.assertGreaterEqual(fresh.size(plan[p]["MINIO_MEMORY"]), 256 * fresh.MIB)

    def test_insufficient_capacity(self):
        with self.assertRaises(SystemExit):
            fresh.allocation(Decimal("2"), 4 * 1024**3)

    def test_bootstrap_values(self):
        import json
        plan = fresh.allocation(Decimal("4"), 15 * 1024**3)
        for p in fresh.BUSINESS:
            plan[p]["WHATSAPP_NUMBER"] = "6281234567890"
        mapping = {k: k for k in plan["order"] if k != "WHATSAPP_NUMBER"}
        values = dict.fromkeys(mapping, "") | {"POSTGRES_PASSWORD": "unchanged"}
        with patch.dict(os.environ, MUMIX_BOOTSTRAP_PLAN=json.dumps(plan)):
            operator_config.fill_bootstrap("order", values, mapping)
        self.assertEqual(values["POSTGRES_PASSWORD"], "unchanged")
        self.assertEqual(values["WHATSAPP_NUMBER"], "6281234567890")
        self.assertTrue(values["FRONTEND_MEMORY"])

    def test_fresh_config_dispatch_and_preserve_existing(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = {p: Path(tmp) / (p + ".env") for p in fresh.PROJECTS}
            existing = paths["landing"]
            existing.write_text("FRONTEND_CPUS=0.2\nFRONTEND_MEMORY=128m\n")
            existing.chmod(0o600)
            with patch.object(fresh, "paths", return_value=paths), \
                 patch.object(fresh, "ROOT", Path(tmp)), \
                 patch.object(fresh, "docker", return_value=str(4)+" "+str(15*1024**3)), \
                 patch.object(fresh, "has_resources", return_value=False), \
                 patch.object(fresh.sys.stdin, "isatty", return_value=True), \
                 patch("builtins.input", return_value="6281234567890"), \
                 patch.object(fresh, "smtp", return_value=SimpleNamespace(returncode=0)), \
                 patch.object(fresh, "command", return_value=SimpleNamespace(returncode=0)), \
                 patch.object(fresh, "scanner") as scanner, patch.object(fresh, "product") as product:
                fresh.configure()
            self.assertEqual(existing.read_text(), "FRONTEND_CPUS=0.2\nFRONTEND_MEMORY=128m\n")
            self.assertEqual(paths["shared"].stat().st_mode & 0o777, 0o600)
            scanner.assert_called_once_with("config")
            self.assertEqual([c.args[:2] for c in product.call_args_list],
                             [("config", p) for p in fresh.PRODUCTS])
            for c in product.call_args_list[1:]:
                self.assertEqual(c.args[2][c.args[1]]["WHATSAPP_NUMBER"], "6281234567890")

    def test_deploy_sequence_and_resume(self):
        rev = "a" * 40
        with patch.object(fresh, "paths", return_value={p: None for p in fresh.PROJECTS}), \
             patch.object(fresh, "exists", return_value=True), \
             patch.object(fresh, "smtp"), patch.object(fresh, "command"), \
             patch.object(fresh.subprocess, "check_output", return_value=rev), \
             patch.object(fresh, "current_revision", side_effect=[rev, None, None]), \
             patch.object(fresh, "scanner", return_value=SimpleNamespace(returncode=1)) as scanner, \
             patch.object(fresh, "product") as product:
            fresh.deploy()
        self.assertEqual(scanner.call_args_list, [call("config"), call("verify", quiet=True, check=False), call("deploy")])
        self.assertEqual(product.call_args_list, [call("config", p) for p in fresh.PRODUCTS] +
                         [call("deploy", "landing"), call("verify", "order"), call("admin", "order"),
                          call("deploy", "booking"), call("deploy", "cash")])

    def test_verify_all(self):
        with patch.object(fresh, "scanner") as scanner, patch.object(fresh, "smtp") as smtp, patch.object(fresh, "product") as product:
            fresh.verify()
        scanner.assert_called_once_with("verify")
        self.assertEqual(smtp.call_args_list, [call("validate"), call("verify")])
        self.assertEqual(product.call_args_list, [call("verify", p) for p in fresh.PRODUCTS])

    def test_no_inherited_admin_password(self):
        with patch.dict(os.environ, ADMIN_PASSWORD="fixture-secret", ADMIN_EMAIL="fixture@example.invalid"):
            env = fresh.env_for("order")
        self.assertNotIn("ADMIN_PASSWORD", env)
        self.assertNotIn("ADMIN_EMAIL", env)
        self.assertEqual(env["PRODUCT"], "order")


if __name__ == "__main__":
    unittest.main()
