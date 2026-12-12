"""Doctor fixtures never use a real Docker daemon."""
import importlib.util
from pathlib import Path
import tempfile
import subprocess
import unittest

spec = importlib.util.spec_from_file_location("doctor", Path(__file__).with_name("doctor.py"))
doctor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(doctor)
IMAGE = "sha256:" + "a" * 64


def fixture(project="order", service="frontend", state="running", health="healthy",
            oom="false", restarts="0", ports="0"):
    return "\t".join((f'"{project}"', f'"{service}"', state, health, oom, restarts, ports, IMAGE))


class DoctorTests(unittest.TestCase):
    def test_healthy(self):
        self.assertEqual(doctor.inspect("order", "frontend", lambda _: fixture())["status"], "PASS")

    def test_fail_closed(self):
        for value in (None, "bad", fixture(project="cash"), fixture(service="postgres"),
                      fixture(state="exited"), fixture(health="unhealthy"),
                      fixture(health="starting"), fixture(oom="true"), fixture(ports="1")):
            with self.subTest(value=value):
                self.assertEqual(doctor.inspect("order", "frontend", lambda _: value)["status"], "FAIL")

    def test_restart_warning(self):
        self.assertEqual(doctor.inspect("order", "frontend", lambda _: fixture(restarts="2"))["status"], "WARN")

    def test_public_no_redirect(self):
        for value in ('{"status":"ok"}\n301', '{"status":"ok"}\n503', '<html>challenge</html>\n200'):
            self.assertEqual(doctor.public_probe("order", lambda *a, **k: subprocess.CompletedProcess([],0,value,""))["status"], "FAIL")
        self.assertEqual(doctor.public_probe("order", lambda *a, **k: subprocess.CompletedProcess([],0,'{"status":"ok"}\n200',""))["status"], "PASS")

    def test_all_is_read_only_and_scanner_once(self):
        calls = []
        def run(args):
            calls.append(args)
            project, service = args[-1].split("-", 1)
            return fixture(project, service)
        with tempfile.TemporaryDirectory() as directory:
            rows = doctor.collect("all", run=run, root=Path(directory))
        self.assertEqual(sum(row["check"] == "shared-scanner" for row in rows), 1)
        self.assertEqual(len(calls), sum(map(len, doctor.SERVICES.values())) + 1)
        self.assertTrue(all(args[:3] == ["docker", "container", "inspect"] for args in calls))
        self.assertEqual(rows[-1]["status"], "WARN")

    def test_wedding_matches_modular_runtime(self):
        self.assertEqual(set(doctor.SERVICES['wedding']),
                         {'frontend', 'worker', 'postgres', 'redis-queue', 'minio'})

    def test_memory_threshold(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "meminfo"
            for available, status in ((500, "PASS"), (100, "WARN"), (40, "FAIL")):
                path.write_text(f"MemTotal: 1000 kB\nMemAvailable: {available} kB\n")
                self.assertEqual(doctor.memory_check(path)["status"], status)

    def test_landing_does_not_require_scanner(self):
        with tempfile.TemporaryDirectory() as directory:
            rows = doctor.collect("landing", run=lambda _: fixture("landing"), root=Path(directory))
        self.assertNotIn("shared-scanner", [row["check"] for row in rows])


if __name__ == "__main__":
    unittest.main()
