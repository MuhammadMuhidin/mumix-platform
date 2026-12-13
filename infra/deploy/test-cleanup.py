import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("cleanup", Path(__file__).with_name("cleanup.py"))
cleanup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cleanup)

def image(letter):
    return "sha256:" + letter * 64


class CleanupTests(unittest.TestCase):
    def setUp(self):
        self.release = {"current": {"revision":"a"*40,"image":image("1")},
                        "previous":{"revision":"b"*40,"image":image("2")}}
        self.calls = []
        self.mismatch = False

    def run_fixture(self, *args):
        self.calls.append(args)
        if args[:2] == ("image","inspect"):
            return image("9") if self.mismatch else image("1" if args[-1].endswith("a"*40) else "2")
        if args[:2] == ("container","inspect"):
            return "order frontend "+image("1")+" running" if args[-1]=="order-frontend" else image("3")
        if args[:2] == ("ps","-aq"):
            return "f"*12
        if args[:2] == ("image","ls"):
            return "\n".join(f"order-frontend {tag*40} {image(digest)}" for tag,digest in
                             (("a","1"),("b","2"),("c","3"),("d","4"),("e","2")))
        raise AssertionError(args)

    def test_protects_active_previous_and_all_container_images(self):
        result = cleanup.plan("order", self.release, self.run_fixture)
        self.assertEqual(result,[{"tag":"order-frontend:"+"d"*40,"image":image("4")}])
        self.assertFalse(any("rm" in args for args in self.calls))

    def test_protected_tag_mismatch_fails(self):
        self.mismatch = True
        with self.assertRaises(ValueError):
            cleanup.plan("order",self.release,self.run_fixture)

    def test_booking_label_must_match(self):
        def run(*args):
            if args[:2] == ("image", "inspect"):
                return image("1") + " " + "f"*40
            raise AssertionError(args)
        with self.assertRaises(ValueError):
            cleanup.plan("booking", self.release, run)

    def test_unsupported_is_non_mutating(self):
        self.assertEqual(cleanup.execute("unknown")["status"],"WARN")


if __name__ == "__main__":
    unittest.main()
