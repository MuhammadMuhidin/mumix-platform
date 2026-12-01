import io
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from volume_snapshot import tar_inventory

class VolumeSnapshotTest(unittest.TestCase):
    def test_inventory(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "volume.tar"
            with tarfile.open(path, "w") as tar:
                member = tarfile.TarInfo("./appendonlydir/appendonly.aof")
                member.size = 3
                tar.addfile(member, io.BytesIO(b"abc"))
            self.assertEqual(tar_inventory(path)["appendonlydir/appendonly.aof"]["size"], 3)
    def test_traversal_and_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name, link in (("../escape", False), ("/absolute", False), ("link", True)):
                path = Path(tmp) / "volume.tar"
                with tarfile.open(path, "w") as tar:
                    member = tarfile.TarInfo(name)
                    if link:
                        member.type = tarfile.SYMTYPE
                        member.linkname = "../secret"
                    tar.addfile(member, io.BytesIO(b""))
                with self.assertRaises(ValueError):
                    tar_inventory(path)
