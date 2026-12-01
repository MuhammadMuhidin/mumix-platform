import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from capacity import GIB, MIB, check_space, pre_snapshot

class CapacityTest(unittest.TestCase):
    def test_shared_filesystem_and_host_reserve(self):
        usage=lambda _:SimpleNamespace(total=116*GIB,free=43*GIB)
        device=lambda _:1
        check_space((("/workspace",15*GIB),("/archives",15*GIB)),"/",usage,device)
        with self.assertRaises(OSError):
            check_space((("/workspace",20*GIB),("/archives",15*GIB)),"/",usage,device)
    def test_separate_stage(self):
        device=lambda p:2 if p==Path("/workspace") else 1
        def usage(p):
            return SimpleNamespace(total=8*GIB,free=7*GIB) if device(p)==2 else SimpleNamespace(total=116*GIB,free=43*GIB)
        check_space((("/workspace",6*GIB),("/archive",2*GIB)),"/",usage,device)
        with self.assertRaises(OSError):
            check_space((("/workspace",7*GIB),("/archive",2*GIB)),"/",usage,device)
    def test_before_snapshot_estimate(self):
        with patch("capacity.estimate_product",return_value=GIB),patch("capacity.check_space") as check:
            self.assertEqual(pre_snapshot("cash",Path("/workspace"),Path("/archive"),object()),GIB)
            req,_=check.call_args.args
            self.assertEqual(req[0][1],5*(5*GIB//4+64*MIB))
            self.assertEqual(req[1][1],2*(5*GIB//4+64*MIB))
    def test_host_reserve_even_on_separate_filesystems(self):
        device=lambda p:1 if p==Path("/") else 2
        def usage(p):
            return SimpleNamespace(total=116*GIB,free=5*GIB) if p==Path("/") else SimpleNamespace(total=16*GIB,free=14*GIB)
        with self.assertRaises(OSError):
            check_space((("/workspace",GIB),("/archive",GIB)),"/",usage,device)
