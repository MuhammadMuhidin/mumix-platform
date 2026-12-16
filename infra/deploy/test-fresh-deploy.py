from decimal import Decimal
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
