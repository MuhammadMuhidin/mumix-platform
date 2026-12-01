import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from restore_images import required_images, prepared_images

A="sha256:"+"a"*64
B="sha256:"+"b"*64
C="sha256:"+"c"*64

class RestoreImageTest(unittest.TestCase):
    def test_required_only_engines_and_operators(self):
        self.assertEqual(required_images("order",{"images":{"postgres":A,"minio":B,"frontend":C}},[A]),(A,B))
        with self.assertRaises(ValueError):
            required_images("order",{"images":{"postgres":A,"minio":"latest"}})
        with self.assertRaises(KeyError):
            required_images("wedding",{"images":{"postgres":A,"minio":B}})
    def test_same_daemon_never_transfers(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls=[]
            def docker(*args,**kwargs):
                calls.append(args)
                return SimpleNamespace(stdout=json.dumps({"Id":A,"Size":10}))
            with prepared_images(docker,docker,(A,),Path(tmp)) as result:
                self.assertIs(result,docker)
            self.assertEqual(calls,[("image","inspect","--format","{{json .}}",A)])
    def test_transfer_exact_missing_image(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            target_root=root/"target";target_root.mkdir()
            calls=[]
            loaded={B}
            def prod(*args,**kwargs):
                calls.append(("prod",args))
                if args[:2]==("image","inspect"):
                    return SimpleNamespace(stdout=json.dumps({"Id":args[-1],"Size":10}))
                if args[:2]==("image","save"):
                    kwargs["stdout"].write(b"synthetic image")
                    return SimpleNamespace()
                raise AssertionError(args)
            def target(*args,**kwargs):
                calls.append(("target",args))
                if args[:2]==("image","inspect"):
                    if args[-1] not in loaded:
                        raise subprocess.CalledProcessError(1,args)
                    return SimpleNamespace(stdout=json.dumps({"Id":args[-1],"Size":10}))
                if args[:2]==("image","load"):
                    self.assertEqual(kwargs["stdin"].read(),b"synthetic image")
                    loaded.add(A)
                    return SimpleNamespace()
                raise AssertionError(args)
            with patch("restore_images.validate_dedicated") as verify,patch("restore_images.metadata",return_value=str(target_root)),patch("restore_images.require_space"):
                with prepared_images(prod,target,(A,B),root) as result:
                    self.assertIs(result,target)
                self.assertEqual(verify.call_count,2)
            self.assertIn(("prod",("image","save",A)),calls)
            self.assertNotIn(("prod",("image","save",B)),calls)
            self.assertFalse(any("rm" in a or "prune" in a for _,a in calls))
    def test_missing_source_fails_before_transfer(self):
        with tempfile.TemporaryDirectory() as tmp:
            def missing(*args,**kwargs):
                if args[:2]!=("image","inspect"):
                    self.fail("Unexpected transfer")
                raise subprocess.CalledProcessError(1,args)
            def prod(*args,**kwargs): return missing(*args,**kwargs)
            with patch("restore_images.validate_dedicated"),patch("restore_images.metadata",return_value=tmp):
                with self.assertRaises(ValueError):
                    with prepared_images(prod,missing,(A,),Path(tmp)):
                        self.fail("Accepted missing image")
