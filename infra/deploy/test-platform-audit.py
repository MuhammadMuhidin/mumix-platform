import importlib.util
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("platform-audit.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class AuditTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.state = self.root / "apps/order/.state/order"
        self.state.mkdir(parents=True, mode=0o700)

    def write(self, path, data):
        path.write_text(json.dumps(data))
        path.chmod(0o600)

    def test_release(self):
        release = {"revision": "a"*40, "image": "sha256:"+"b"*64}
        self.write(self.state/"release.json", {"current": release})
        self.assertEqual(audit.release_status(self.root,"order")["current"], release)
        self.write(self.state/"pending.json", {})
        self.assertEqual(audit.release_status(self.root,"order")["status"], "WARN")

    def test_booking_native_image_record(self):
        folder = self.root / "apps/booking/.state/booking"
        folder.mkdir(parents=True, mode=0o700)
        rev = "a"*40
        image = "sha256:"+"b"*64
        self.write(folder/"release.json", {"revision":rev,"image":image+" "+rev})
        self.assertEqual(audit.release_status(self.root,"booking")["current"], {"revision":rev,"image":image})
        self.write(folder/"release.json", {"revision":rev,"image":image+" "+"c"*40})
        self.assertEqual(audit.release_status(self.root,"booking")["status"], "FAIL")

    def test_invalid_release_no_secret_output(self):
        self.write(self.state/"release.json", {"current": {"revision": "fixture-secret"}})
        result = audit.release_status(self.root,"order")
        self.assertEqual(result["status"], "FAIL")
        self.assertNotIn("fixture-secret", json.dumps(result))

    def test_archive_checksum(self):
        base = self.state/"migration-backups"
        base.mkdir(mode=0o700)
        folder = base/("c"*32)
        folder.mkdir(mode=0o700)
        dump = folder/"order.dump"
        dump.write_bytes(b"fixture")
        dump.chmod(0o600)
        self.write(folder/"manifest.json", {"context":"a"*64, "archives":{"order":hashlib.sha256(b"fixture").hexdigest()}})
        result = audit.backup_status(self.root,"order",True)
        self.assertEqual(result["archives"][0]["status"], "PASS")
        self.assertEqual(result["status"], "WARN")
        dump.write_bytes(b"corrupt")
        self.assertEqual(audit.backup_status(self.root,"order",True)["status"], "FAIL")

    def test_symlink_archive_rejected(self):
        base = self.state/"migration-backups"
        base.mkdir(mode=0o700)
        (base/("d"*32)).symlink_to(self.state, target_is_directory=True)
        self.assertEqual(audit.backup_status(self.root,"order",True)["status"], "FAIL")

    def test_no_state_and_landing(self):
        self.assertEqual(audit.backup_status(self.root,"booking")["status"], "WARN")
        self.assertEqual(audit.backup_status(self.root,"landing")["status"], "PASS")


if __name__ == "__main__":
    unittest.main()
