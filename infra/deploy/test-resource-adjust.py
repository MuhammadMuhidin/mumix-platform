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
            ("booking", "minio", 92.36, "0.01", 192, "0.2"),
            ("order", "frontend", 100, "0.01", 256, "0.2"),
            ("order", "frontend", 100, "0.65", 256, "1.3"),
            ("cash", "postgres", 34.25, "0.0075", 128, "0.2"),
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
        cash = b"FRONTEND_CPUS=1\nAPP_CPUS=1\nFRONTEND_MEMORY=128m\nAPP_MEMORY=128m\n"
        self.assertEqual(adjust.rewrite(cash, "cash", values),
                         b"FRONTEND_CPUS=0.5\nAPP_CPUS=0.5\nFRONTEND_MEMORY=192m\nAPP_MEMORY=192m\n")
        for product, alias in (("order", "ORDER_APP_CPUS"), ("booking", "APP_CPUS"), ("cash", "APP_CPUS")):
            with self.assertRaises(ValueError):
                adjust.rewrite(("FRONTEND_CPUS=1\n"+alias+"=2\n").encode(), product, values)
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

    def test_preferences_defaults_and_persistence(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ".resource-adjust.json"
            self.assertEqual(adjust.load_preferences(path), (50, 50))
            self.assertFalse(path.exists())
            adjust.save_preferences(path, 60, 40)
            self.assertEqual(adjust.load_preferences(path), (60, 40))
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            adjust.save_preferences(path, 35, 70)
            self.assertEqual(adjust.load_preferences(path), (35, 70))

    def test_preferences_reject_invalid_or_unsafe_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ".resource-adjust.json"
            for data in (b"bad json", b'{"ram_percent":81,"cpu_percent":50}',
                         b'{"ram_percent":true,"cpu_percent":50}',
                         b'{"ram_percent":50,"cpu_percent":"50"}'):
                path.write_bytes(data)
                path.chmod(0o600)
                with self.assertRaises(ValueError):
                    adjust.load_preferences(path)
            path.write_bytes(b'{"ram_percent":50,"cpu_percent":50}')
            path.chmod(0o644)
            with self.assertRaises(ValueError):
                adjust.load_preferences(path)
            path.unlink()
            path.symlink_to(Path(tmp) / "missing")
            with self.assertRaises(ValueError):
                adjust.load_preferences(path)
            with self.assertRaises(ValueError):
                adjust.save_preferences(path, 50, 50)

    def test_preferences_saved_only_after_success(self):
        # Exercise main with isolated operations and a single synthetic service.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "infra/deploy").mkdir(parents=True)
            env = root / "apps/landing/.env"
            env.parent.mkdir(parents=True)
            env.write_bytes(b"FRONTEND_CPUS=0.2\nFRONTEND_MEMORY=64m\n")
            env.chmod(0o600)
            pref = root / "infra/deploy/.resource-adjust.json"
            adjust.save_preferences(pref, 60, 40)
            row = {"Id": "fixture", "HostConfig": {"Memory": 64 * adjust.MIB,
                   "NanoCpus": 200000000}}
            for dry, fail, expected in (("1", False, (60, 40)),
                                         ("0", True, (60, 40)),
                                         ("0", False, (50, 30))):
                def operation(project, action):
                    if fail and action == "resources":
                        raise adjust.subprocess.CalledProcessError(1, "fixture")
                with patch.object(adjust, "ROOT", root), patch.object(adjust, "PROJECTS", ("landing",)), \
                     patch.dict(adjust.os.environ, {"RESOURCE_ADJUST_DRY_RUN": dry}, clear=True), \
                     patch.object(adjust, "docker", return_value="4 16106127360"), \
                     patch.object(adjust, "inspect", return_value=row), \
                     patch.object(adjust, "identity"), patch.object(adjust, "healthy", return_value=True), \
                     patch.object(adjust, "sample", return_value={"fixture": (2 * adjust.MIB, Decimal("0.01"))}), \
                     patch.object(adjust, "operation", side_effect=operation), \
                     patch("builtins.input", side_effect=["50", "30"]) as prompt:
                    if fail:
                        with self.assertRaises(adjust.subprocess.CalledProcessError):
                            adjust.main()
                    else:
                        adjust.main()
                    self.assertIn("[60]", prompt.call_args_list[0].args[0])
                    self.assertIn("[40]", prompt.call_args_list[1].args[0])
                self.assertEqual(adjust.load_preferences(pref), expected)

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
