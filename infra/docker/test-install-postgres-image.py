#!/usr/bin/env python3
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec = importlib.util.spec_from_file_location("installer", Path(__file__).with_name("install-postgres-image.py"))
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)

REV = "a" * 40
IMAGE = "sha256:" + "b" * 64


class TestBundle(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.out = self.root / "out"
        self.out.mkdir()
        self.archive = self.root / "artifact.zip"

    def bundle(self, *, extra=False, wrong_manifest=False, bad_checksum=False):
        manifest = json.dumps({"revision": REV, "source": installer.SOURCE,
                               "local_tag": "wrong" if wrong_manifest else installer.TAG,
                               "image_id": IMAGE, "postgres_major": 17, "scope": "candidate-only"}).encode()
        image = b"synthetic image"
        sums = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                       for name, data in (("manifest.json", manifest), ("image.tar.zst", image)))
        with zipfile.ZipFile(self.archive, "w") as z:
            z.writestr("manifest.json", manifest)
            z.writestr("image.tar.zst", image)
            z.writestr("SHA256SUMS", "invalid" if bad_checksum else sums)
            if extra:
                z.writestr("../escape", "bad")
        return installer.sha(self.archive)

    def test_valid(self):
        self.assertEqual(installer.validate(self.archive, self.out, self.bundle(), REV), IMAGE)

    def test_wrong_digest(self):
        self.bundle()
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            installer.validate(self.archive, self.out, "c" * 64, REV)

    def test_extra_file(self):
        with self.assertRaisesRegex(ValueError, "Unexpected artifact entries"):
            installer.validate(self.archive, self.out, self.bundle(extra=True), REV)

    def test_bad_manifest(self):
        with self.assertRaisesRegex(ValueError, "Unexpected source"):
            installer.validate(self.archive, self.out, self.bundle(wrong_manifest=True), REV)

    def test_bad_checksum(self):
        with self.assertRaisesRegex(ValueError, "checksums differ"):
            installer.validate(self.archive, self.out, self.bundle(bad_checksum=True), REV)

    def test_wrong_revision(self):
        with self.assertRaisesRegex(ValueError, "Unexpected source"):
            installer.validate(self.archive, self.out, self.bundle(), "c" * 40)

    @patch.object(installer.subprocess, "run")
    @patch.object(installer.subprocess, "check_output", return_value="linux/x86_64")
    @patch.object(installer, "inspect", return_value={"Id": "sha256:" + "c" * 64})
    def test_refuses_overwrite(self, inspect, info, run):
        with self.assertRaisesRegex(ValueError, "refusing overwrite"):
            installer.load(self.out, IMAGE)
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
