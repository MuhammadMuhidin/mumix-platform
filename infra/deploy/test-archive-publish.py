import hashlib
import io
import json
import tarfile
from pathlib import Path
import tempfile
import unittest

import archive_publish


class ArchivePublication(unittest.TestCase):
    def fixture(self, source, product):
        (source / "database.dump").write_bytes(b"synthetic database")
        with tarfile.open(source / "objects.tar", "w") as archive:
            info = tarfile.TarInfo("inventory.json")
            info.size = 2
            archive.addfile(info, io.BytesIO(b"{}"))
        manifest = {
            "database": archive_publish.digest(source / "database.dump"),
            "objects": archive_publish.digest(source / "objects.tar"),
            "bucket": {"cash": "cash-private", "order": "order-menu", "booking": "booking-private"}[product],
            "schema": [] if product != "booking" else {},
        }
        if product == "cash":
            manifest["ledger"] = None
        else:
            manifest.update(format=1, product=product, revision="a" * 40)
        (source / "manifest.json").write_text(json.dumps(manifest))

    def test_all_products_share_publication_and_reject_corruption(self):
        for product in ("order", "booking", "cash"):
            with self.subTest(product=product), tempfile.TemporaryDirectory() as root:
                source, dest = Path(root) / "source", Path(root) / "dest"
                source.mkdir(mode=0o700)
                dest.mkdir(mode=0o700)
                self.fixture(source, product)
                name = archive_publish.publish(source, dest, product)
                final = dest / name
                self.assertTrue(name.endswith(hashlib.sha256(final.read_bytes()).hexdigest() + ".tar"))
                self.assertEqual(final.stat().st_mode & 0o777, 0o600)
                (source / "database.dump").write_bytes(b"corrupt")
                with self.assertRaises(ValueError):
                    archive_publish.publish(source, dest, product)
                self.assertEqual(list(dest.iterdir()), [final])

    def test_symlink_input_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            source, dest = Path(root) / "source", Path(root) / "dest"
            source.mkdir(mode=0o700)
            dest.mkdir(mode=0o700)
            self.fixture(source, "cash")
            path = source / "database.dump"
            path.rename(source / "original")
            path.symlink_to(source / "original")
            with self.assertRaises(ValueError):
                archive_publish.publish(source, dest, "cash")
            self.assertEqual(list(dest.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
