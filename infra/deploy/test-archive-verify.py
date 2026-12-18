import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("archive_verify", Path(__file__).with_name("archive-verify.py"))
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def tar_bytes(entries):
    result = io.BytesIO()
    with tarfile.open(fileobj=result, mode="w") as archive:
        for name, data in entries:
            member = tarfile.TarInfo(name)
            member.size = len(data)
            archive.addfile(member, io.BytesIO(data))
    return result.getvalue()


class ArchiveTests(unittest.TestCase):
    def backup(self, path, bad=False, extra=False):
        payload = b"fixture-object"
        inventory = {"fixture/key": {"member": "0", "digest": sha(b"bad" if bad else payload), "mime": "image/webp"}}
        entries = [("0", payload), ("inventory.json", json.dumps(inventory).encode())]
        if extra:
            entries.append(("1", b"unexpected"))
        objects = tar_bytes(entries)
        db = b"fixture-db"
        manifest = {"format":1,"product":"order","bucket":"order-menu","database":sha(db),"objects":sha(objects)}
        path.write_bytes(tar_bytes([("database.dump", db), ("objects.tar", objects), ("manifest.json", json.dumps(manifest).encode())]))

    def test_valid(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"backup.tar"
            self.backup(path)
            self.assertEqual(verify.verify_archive(path, "order")["object_count"], 1)
            with self.assertRaises(ValueError):
                verify.verify_archive(path, "booking")

    def test_cash_legacy_format_and_product_boundary(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"backup.tar"
            self.backup(path)
            with self.assertRaises(ValueError):
                verify.verify_archive(path, "cash")
            db = b"cash-db"
            objects = tar_bytes([("inventory.json", b"{}")])
            manifest = dict(schema=[], ledger=None, bucket="cash-private",
                            database=sha(db), objects=sha(objects))
            path.write_bytes(tar_bytes([("database.dump", db), ("objects.tar", objects),
                                       ("manifest.json", json.dumps(manifest).encode())]))
            self.assertEqual(verify.verify_archive(path, "cash", expected_bucket="cash-private")["object_count"], 0)
            with self.assertRaises(ValueError):
                verify.verify_archive(path, "cash", expected_bucket="other-private")
            with self.assertRaises(ValueError):
                verify.verify_archive(path, "order")

    def test_database_only_product_boundary(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"backup.tar"
            db = b"fixture"
            for product in verify.DATABASE_ONLY:
                objects = tar_bytes([("inventory.json", b"{}")])
                manifest = dict(format=1, product=product, bucket=None,
                                schema={"0001_foundation.sql":"a"*64},
                                database=sha(db), objects=sha(objects))
                path.write_bytes(tar_bytes([("database.dump", db), ("objects.tar", objects),
                                           ("manifest.json", json.dumps(manifest).encode())]))
                self.assertEqual(verify.verify_archive(path, product)["object_count"], 0)
                with self.assertRaises(ValueError):
                    verify.verify_archive(path, "order")
                other = next(p for p in verify.DATABASE_ONLY if p != product)
                with self.assertRaises(ValueError):
                    verify.verify_archive(path, other)

    def test_bad_inner_checksum_even_when_outer_matches(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"backup.tar"
            self.backup(path, bad=True)
            with self.assertRaises(ValueError):
                verify.verify_archive(path, "order")

    def test_unlisted_object_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"backup.tar"
            self.backup(path, extra=True)
            with self.assertRaises(ValueError):
                verify.verify_archive(path, "order")


if __name__ == "__main__":
    unittest.main()
