import io
import json
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from archive import unpack, private_dir, require_space, validate_manifest
from gate import plan, protect
from jobs import serial_lock, Retryable
from restore import budget


class FailureTest(unittest.TestCase):
    def test_archive_path_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "archive.tar"
            with tarfile.open(source, "w") as tar:
                item = tarfile.TarInfo("../outside")
                item.size = 3
                tar.addfile(item, io.BytesIO(b"bad"))
            with self.assertRaises(ValueError):
                unpack(source, root / "target", "cash")
            self.assertFalse((root.parent / "outside").exists())

    def test_duplicate_entries(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "archive.tar"
            with tarfile.open(source, "w") as tar:
                for _ in range(2):
                    item = tarfile.TarInfo("manifest.json")
                    item.size = 2
                    tar.addfile(item, io.BytesIO(b"{}"))
            with self.assertRaises(ValueError):
                unpack(source, root / "target", "cash")

    def test_manifest_and_space(self):
        with self.assertRaises(ValueError):
            validate_manifest({"version": 1, "product": "booking", "metadata": {}, "files": {}}, "cash")
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(OSError):
                require_space(Path(tmp), 2**100)

    def test_serial_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            lock = Path(tmp) / "lock"
            with serial_lock(lock):
                with self.assertRaises(Retryable):
                    with serial_lock(lock):
                        self.fail("Concurrent backup acquired lock")

    def test_budget_shares(self):
        try:
            cpu, ram = budget(1)
            half_cpu, half_ram = budget(2)
        except ValueError:
            self.skipTest("Host too small for isolated restore")
        self.assertAlmostEqual(float(cpu), float(half_cpu) * 2)
        self.assertLessEqual(int(half_ram) * 2, int(ram))

if __name__ == "__main__":
    unittest.main()
