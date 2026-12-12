import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("drill", Path(__file__).with_name("restore-drill.py"))
drill = importlib.util.module_from_spec(spec)
spec.loader.exec_module(drill)


class DrillTests(unittest.TestCase):
    def test_no_network_or_production_mounts(self):
        args = drill.docker_args("booking", "sha256:"+"a"*64, "mumix-restore-drill-fixture")
        self.assertEqual(args[args.index("--network")+1], "none")
        self.assertEqual(args[args.index("--pull")+1], "never")
        self.assertIn("--rm", args)
        self.assertEqual(args[args.index("--user")+1], "postgres")
        for forbidden in ("-v", "--volume", "--mount", "-p", "--publish", "--privileged", "--env-file"):
            self.assertNotIn(forbidden, args)

    def test_rejects_mutable_image_and_other_product(self):
        with self.assertRaises(ValueError):
            drill.docker_args("order", "postgres:latest", "fixture")
        with self.assertRaises(ValueError):
            drill.docker_args("wedding", "sha256:"+"a"*64, "fixture")

    def test_native_histories(self):
        self.assertTrue(drill.history_matches("order", "a:b\nc:d", ["a:b","c:d"]))
        self.assertFalse(drill.history_matches("order", "a:b", ["a:b","c:d"]))
        self.assertTrue(drill.history_matches("booking", '{"a":"b"}', {"a":"b"}))
        self.assertFalse(drill.history_matches("booking", '{"a":"c"}', {"a":"b"}))


if __name__ == "__main__":
    unittest.main()
