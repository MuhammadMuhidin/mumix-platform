"""Offline regression tests for interactive resource adjustment."""
from decimal import Decimal
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import resource_adjust as adjust


class ResourceAdjust(unittest.TestCase):
    def test_limits_round_up_and_scanner_floor(self):
        cap = (Decimal(4), 15 * 1024**3)
        for project, service, used, cpu_used, expected, expected_cpu in (
            ("cash", "frontend", 89.41, "0.1138", 192, "0.3"),
            ("booking", "frontend", 65.06, "0", 192, "0.2"),
            ("wedding", "worker", 92.36, "0.01", 192, "0.2"),
            ("wedding", "postgres", 34.25, "0.0075", 128, "0.2"),
            ("landing", "frontend", 2.672, "0.0338", 64, "0.2"),
            ("order", "frontend", 103.4, "0.182", 256, "0.4"),
            ("shared", "scanner", 949.2, "0.0001", 3072, "1"),
        ):
            cpu, mem = adjust.limits(project, service, int(used * adjust.MIB),
                                     Decimal(cpu_used), 50, 50, cap)
            self.assertEqual(mem // adjust.MIB, expected)
            self.assertEqual(cpu, Decimal(expected_cpu))
            self.assertLessEqual(used * adjust.MIB / mem, 0.5)
            self.assertLessEqual(Decimal(cpu_used) / cpu, Decimal("0.5"))

    def test_independent_targets_and_capacity(self):
        self.assertEqual(adjust.inputs("50", "40"), (50, 40))
        for ram, cpu in (("0", "50"), ("81", "50"), ("50", "NaN"),
                         ("50", "0"), ("50", "81"), ("50", "0.5")):
            with self.assertRaises(ValueError):
                adjust.inputs(ram, cpu)
        cap = (Decimal(4), 15 * 1024**3)
        self.assertEqual(adjust.limits("order", "frontend", 100 * adjust.MIB,
                         Decimal("0.3"), 50, 40, cap), (Decimal("0.8"), 256 * adjust.MIB))
        with self.assertRaises(ValueError):
            adjust.limits("shared", "scanner", 1024, Decimal(0), 50, 50, (Decimal(4), 1024))
        with self.assertRaises(ValueError):
            adjust.limits("order", "frontend", 1024, Decimal(3), 50, 50, cap)

    def test_preserve_secrets_and_aliases(self):
        data = b"# private\r\nSECRET=fixture\r\nORDER_APP_CPUS=1\r\nFRONTEND_MEMORY=128m\r\n"
        values = {"frontend": (Decimal("0.5"), 192 * adjust.MIB)}
        self.assertEqual(adjust.rewrite(data, "order", values),
                         b"# private\r\nSECRET=fixture\r\nORDER_APP_CPUS=0.5\r\nFRONTEND_MEMORY=192m\r\n")
        cash = b"FRONTEND_CPUS=1\nAPP_CPUS=2\nFRONTEND_MEMORY=128m\nAPP_MEMORY=256m\n"
        self.assertEqual(adjust.rewrite(cash, "cash", values),
                         b"FRONTEND_CPUS=0.5\nAPP_CPUS=0.5\nFRONTEND_MEMORY=192m\nAPP_MEMORY=192m\n")
        with self.assertRaises(ValueError):
            adjust.rewrite(b"FRONTEND_CPUS=1\nORDER_APP_CPUS=2\n", "order", values)
        with self.assertRaises(ValueError):
            adjust.rewrite(b"APP_CPUS=1\nAPP_CPUS=2\n", "cash", values)

    def test_private_atomic_write_and_concurrent_edit(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ".env"
            path.write_bytes(b"FRONTEND_MEMORY=128m\n")
            path.chmod(0o600)
            old = adjust.read_private(path)
            adjust.atomic_write(path, old, b"FRONTEND_MEMORY=192m\n")
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.read_bytes(), b"FRONTEND_MEMORY=192m\n")
            with self.assertRaises(ValueError):
                adjust.atomic_write(path, old, b"unexpected")
            link = Path(tmp) / "link"
            link.symlink_to(path)
            with self.assertRaises(ValueError):
                adjust.read_private(link)

    def test_sample_uses_highest_and_rejects_missing(self):
        with patch.object(adjust, "docker", side_effect=[
            '{"ID":"abc","MemUsage":"90MiB / 128MiB","CPUPerc":"18.20%"}',
            '{"ID":"abc","MemUsage":"100MiB / 128MiB","CPUPerc":"0.10%"}',
            '{"ID":"abc","MemUsage":"95MiB / 128MiB","CPUPerc":"5.00%"}',
        ]):
            self.assertEqual(adjust.sample(["abc"]), {"abc": (100 * adjust.MIB, Decimal("0.182"))})
        with patch.object(adjust, "docker", return_value=""):
            with self.assertRaises(ValueError):
                adjust.sample(["abc"])
        with patch.object(adjust, "docker", return_value='{"ID":"abc","MemUsage":"90MiB / 128MiB","CPUPerc":"--"}'):
            with self.assertRaises(ValueError):
                adjust.sample(["abc"])


if __name__ == "__main__":
    unittest.main()
