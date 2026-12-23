import hashlib
import io
import tarfile
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("backup", Path(__file__).with_name("business-backup.py"))
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class BackupTests(unittest.TestCase):
    def test_publish_archive_with_checksum(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            work = root / "work"
            work.mkdir()
            destination = root / "destination"
            destination.mkdir(mode=0o700)
            (work / "database.dump").write_bytes(b"db")
            with tarfile.open(work / "objects.tar", "w") as archive:
                member = tarfile.TarInfo("inventory.json")
                member.size = 2
                archive.addfile(member, io.BytesIO(b"{}"))
            release = {"revision": "a"*40, "schema": ["fixture"]}
            name = backup.publish(work, destination, "order", release)
            self.assertTrue(name.endswith(hashlib.sha256((destination/name).read_bytes()).hexdigest()+".tar"))
            self.assertEqual((destination/name).stat().st_mode & 0o777, 0o600)
            self.assertEqual(len(list(destination.iterdir())), 1)

    def test_publish_database_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            work = root / "work"
            work.mkdir()
            (work / "database.dump").write_bytes(b"fixture")
            with tarfile.open(work / "objects.tar", "w") as archive:
                member = tarfile.TarInfo("inventory.json")
                member.size = 2
                archive.addfile(member, io.BytesIO(b"{}"))
            for product in ("kos", "laundry", "absen"):
                destination = root / product
                destination.mkdir(mode=0o700)
                name = backup.publish(work, destination, product,
                                      {"revision":"a"*40,"schema":{"0001_foundation.sql":"b"*64}})
                self.assertEqual(backup.archive_verify.verify_archive(destination/name,product)["object_count"],0)

    def test_unsafe_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "unsafe"
            path.mkdir(mode=0o755)
            # mkdir is filtered by the runner's restrictive umask.
            path.chmod(0o755)
            with self.assertRaises(ValueError):
                backup.private_dir(path)

    def test_unsupported_product(self):
        with self.assertRaises(ValueError):
            backup.backup("unknown", {}, Path("/not-used"))


if __name__ == "__main__":
    unittest.main()
