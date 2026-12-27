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
        plan = fresh.allocation(Decimal("8"), 15 * 1024**3)
        self.assertEqual(set(plan), set(fresh.PROJECTS))
        cpu = sum(Decimal(v) for p in plan.values() for k, v in p.items() if k.endswith("CPUS"))
        ram = sum(fresh.size(v) for p in plan.values() for k, v in p.items() if k.endswith("MEMORY"))
        self.assertLessEqual(cpu, Decimal("6.4"))
        self.assertLessEqual(ram, 15 * 1024**3 * 65 // 100)
        for p in ("cash", "order", "booking"):
            self.assertGreaterEqual(fresh.size(plan[p]["MINIO_MEMORY"]), 256 * fresh.MIB)

    def test_insufficient_capacity(self):
        with self.assertRaises(SystemExit):
            fresh.allocation(Decimal("2"), 4 * 1024**3)

    def test_four_cpu_capacity_keeps_reserves_and_memory_minima(self):
        memory = 16112726016
        plan = fresh.allocation(Decimal("4"), memory)
        cpu = [Decimal(v) for p in plan.values() for k, v in p.items() if k.endswith("CPUS")]
        ram = [fresh.size(v) for p in plan.values() for k, v in p.items() if k.endswith("MEMORY")]
        self.assertLessEqual(sum(cpu), Decimal("3.2"))
        self.assertLessEqual(sum(ram), memory * 65 // 100)
        self.assertEqual(Decimal(plan["shared"]["SHARED_SCANNER_CPUS"]), Decimal("1"))
        self.assertGreaterEqual(fresh.size(plan["shared"]["SHARED_SCANNER_MEMORY"]), 3072 * fresh.MIB)
        other_cpu = [Decimal(v) for p, values in plan.items() if p != "shared"
                     for k, v in values.items() if k.endswith("CPUS")]
        self.assertGreaterEqual(min(other_cpu), Decimal("0.1"))
        self.assertLessEqual(max(other_cpu) - min(other_cpu), Decimal("0.01"))
        for p, services in fresh.SERVICES.items():
            if p != "shared":
                for service in services:
                    floor = 128 if p == "landing" else 256
                    self.assertGreaterEqual(fresh.size(plan[p][fresh.aliases(p, service, "MEMORY")[0]]),
                                            floor * fresh.MIB)

    def test_compact_plan_still_rejects_insufficient_cpu_or_memory(self):
        for cpus, memory in ((Decimal("3"), 16112726016),
                             (Decimal("4"), 4 * 1024**3)):
            with self.subTest(cpus=cpus, memory=memory), self.assertRaises(SystemExit):
                fresh.allocation(cpus, memory)

    def test_existing_limits_cannot_overcommit_capacity(self):
        plan = fresh.allocation(Decimal("4"), 16112726016)
        plan["landing"]["FRONTEND_CPUS"] = "2"
        with self.assertRaisesRegex(SystemExit, "melebihi kapasitas Docker"):
            fresh.actual_limits({}, {p: None for p in fresh.PROJECTS}, Decimal("4"),
                                16112726016, prepared=plan)

    def test_bootstrap_values(self):
        import json
        plan = fresh.allocation(Decimal("8"), 15 * 1024**3)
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
                 patch.object(fresh, "docker", return_value="4 16112726016"), \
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

    def test_complete_partial_config_without_overwriting_secrets_or_limits(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = {p: Path(tmp) / (p + ".env") for p in fresh.PROJECTS}
            original = b"# original\r\nPOSTGRES_PASSWORD=fixture\r\nORDER_APP_CPUS=0.2\r\nFRONTEND_MEMORY=\r\nWHATSAPP_NUMBER=\r\n"
            paths["order"].write_bytes(original)
            paths["order"].chmod(0o600)
            with patch.object(fresh, "paths", return_value=paths), \
                 patch.object(fresh, "ROOT", Path(tmp)), \
                 patch.object(fresh, "docker", return_value=f"8 {15*1024**3}"), \
                 patch.object(fresh, "has_resources", return_value=False), \
                 patch.object(fresh.sys.stdin, "isatty", return_value=True), \
                 patch("builtins.input", return_value="6281234567890"), \
                 patch.object(fresh, "smtp", return_value=SimpleNamespace(returncode=0)), \
                 patch.object(fresh, "command", return_value=SimpleNamespace(returncode=0)), \
                 patch.object(fresh, "scanner"), patch.object(fresh, "product"):
                fresh.configure()
            updated = paths["order"].read_bytes()
            self.assertIn(b"# original\r\nPOSTGRES_PASSWORD=fixture\r\nORDER_APP_CPUS=0.2\r\n", updated)
            self.assertIn(b"WHATSAPP_NUMBER=6281234567890\r\n", updated)
            self.assertNotIn(b"FRONTEND_MEMORY=\r\n", updated)
            self.assertEqual(paths["order"].stat().st_mode & 0o777, 0o600)
            self.assertEqual(fresh.missing_resources("order", operator_config.read(paths["order"])), [])

    def test_partial_config_with_existing_state_is_not_modified(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = {p: root / (p + ".env") for p in fresh.PROJECTS}
            original = b"FRONTEND_CPUS=\nPOSTGRES_PASSWORD=fixture\n"
            paths["order"].write_bytes(original)
            paths["order"].chmod(0o600)
            state = root / "apps/order/.state/order"
            state.mkdir(parents=True)
            (state / "release.json").write_text("{}")
            with patch.object(fresh, "ROOT", root), patch.object(fresh, "paths", return_value=paths), \
                 patch.object(fresh, "docker", return_value=f"8 {15*1024**3}"), \
                 patch.object(fresh, "has_resources", return_value=False), \
                 patch.object(fresh, "command") as command:
                with self.assertRaisesRegex(SystemExit, "Resource/state existing"):
                    fresh.configure()
                command.assert_not_called()
            self.assertEqual(paths["order"].read_bytes(), original)

    def test_conflicting_or_invalid_existing_resource_rejected(self):
        for settings in ({"FRONTEND_CPUS": "1", "ORDER_APP_CPUS": "2"},
                         {"FRONTEND_CPUS": "not-a-number"}):
            with self.assertRaises(SystemExit):
                fresh.missing_resources("order", settings)

    def test_fill_empty_fields_rejects_nonempty_values(self):
        with self.assertRaises(SystemExit):
            fresh.fill_empty_fields(b"FRONTEND_CPUS=1\n", {"FRONTEND_CPUS": "2"})

    def test_deploy_sequence_and_resume(self):
        rev = "a" * 40
        with patch.object(fresh, "paths", return_value={p: None for p in fresh.PROJECTS}), \
             patch.object(fresh, "exists", return_value=True), \
             patch.object(fresh, "smtp"), patch.object(fresh, "command"), \
             patch.object(fresh.subprocess, "check_output", return_value=rev), \
             patch.object(fresh, "current_revision", side_effect=[rev, None, None, None, None, None]), \
             patch.object(fresh, "scanner", return_value=SimpleNamespace(returncode=1)) as scanner, \
             patch.object(fresh, "product") as product:
            fresh.deploy()
        self.assertEqual(scanner.call_args_list, [call("config"), call("verify", quiet=True, check=False), call("deploy")])
        self.assertEqual(product.call_args_list, [call("config", p) for p in fresh.PRODUCTS] +
                         [call("deploy", "landing"), call("verify", "order"), call("admin", "order"),
                          call("deploy", "booking"), call("deploy", "cash"), call("deploy", "kos"), call("deploy", "laundry"), call("deploy", "absen")])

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
