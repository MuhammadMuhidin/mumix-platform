import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from restore_daemon import validate_dedicated,validate_socket,select_restore_docker

class RestoreDaemonTest(unittest.TestCase):
    def test_reject_default_socket(self):
        with self.assertRaises((ValueError,OSError)):
            validate_socket("/var/run/docker.sock")
    def test_distinct_identity_and_empty_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            a=root/"prod";a.mkdir()
            b=root/"restore";b.mkdir()
            def runner(ident,path,occupied=False):
                def run(*args,**kw):
                    if args[0]=="context": value="unix:///var/run/docker.sock"
                    elif args[-1]=="{{.ID}}": value=ident
                    elif args[-1]=="{{.DockerRootDir}}": value=str(path)
                    elif args[0] in ("ps","volume"): value="existing" if occupied else ""
                    else: raise AssertionError(args)
                    return SimpleNamespace(stdout=value)
                return run
            prod=runner("production",a)
            good=runner("isolated",b)
            with patch("restore_daemon.encrypted_mount",side_effect=lambda p:p),patch.dict("os.environ",{"DOCKER_HOST":""}):
                self.assertIs(validate_dedicated(prod,good),good)
                for bad in (runner("production",b),runner("isolated",a),runner("isolated",b,True)):
                    with self.assertRaises(ValueError):
                        validate_dedicated(prod,bad)
    def test_default_requires_existing_encryption_check(self):
        with tempfile.TemporaryDirectory() as tmp:
            config=Path(tmp)/"missing.json"
            prod=object()
            with patch("restore_daemon.verify_docker_storage") as verify:
                self.assertIs(select_restore_docker(prod,config),prod)
                verify.assert_called_once_with(prod)
