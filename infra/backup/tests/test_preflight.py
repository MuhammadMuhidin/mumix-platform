import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from preflight import GIB,disk_plan,data_mount,measure

class PreflightTest(unittest.TestCase):
    def test_capacity(self):
        p=disk_plan({"cash":GIB,"order":2*GIB},43*GIB,116*GIB)
        self.assertEqual(p["estimated_retained_bytes"],30*GIB)
        self.assertEqual(p["estimated_peak_scratch_bytes"],20*GIB)
        self.assertFalse(p["estimate_fits"])
        self.assertTrue(disk_plan({"cash":GIB},43*GIB,116*GIB)["estimate_fits"])
    def test_invalid_capacity(self):
        for sizes in ({},{"landing":0},{"cash":-1},{"cash":True}):
            with self.assertRaises(ValueError):
                disk_plan(sizes,43*GIB,116*GIB)
    def test_wrong_volume(self):
        with self.assertRaises(ValueError):
            data_mount("cash","postgres",[{"Destination":"/var/lib/postgresql/data","Type":"volume","Name":"order_postgres"}])
    def test_measure_only_known_mount(self):
        calls=[]
        def runner(*args):
            calls.append(args)
            if args[1]=="ps": return "a"*64
            if args[1]=="inspect": return '[{"Destination":"/data","Type":"volume","Name":"booking_objects"}]'
            if args[1:3]==("volume","inspect"): return '{"com.docker.compose.project":"booking"}'
            if args[1]=="exec": return "12 /data"
            raise AssertionError(args)
        self.assertEqual(measure("booking","minio",runner),12288)
        self.assertTrue(all("Config.Env" not in a for c in calls for a in c))
