import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("export",Path(__file__).with_name("backup-export.py"))
export = importlib.util.module_from_spec(spec)
spec.loader.exec_module(export)


class ExportTests(unittest.TestCase):
    def test_only_explicit_fingerprint(self):
        args = export.encryption_args("A"*40, Path("/private/a.tar"),Path("/private/b.gpg"))
        self.assertIn("--encrypt",args)
        self.assertIn("--no-encrypt-to",args)
        self.assertEqual(args[args.index("--recipient")+1],"A"*40)
        with self.assertRaises(ValueError):
            export.encryption_args("someone@example.test",Path("/a"),Path("/b"))

    def test_refuse_same_filesystem_before_gpg(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            source=root/("20261212T000000Z-"+"a"*64+".tar")
            source.write_bytes(b"fixture")
            source.chmod(0o600)
            destination=root/"destination"
            destination.mkdir(mode=0o700)
            with self.assertRaises(ValueError):
                export.export("order",source,destination,"A"*40)
            self.assertEqual(list(destination.iterdir()),[])

    def test_private_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"public"
            path.mkdir(mode=0o755)
            # mkdir is filtered by the runner's restrictive umask.
            path.chmod(0o755)
            with self.assertRaises(ValueError):
                export.private(path,directory=True)


if __name__=="__main__":
    unittest.main()
