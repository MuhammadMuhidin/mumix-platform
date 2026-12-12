"""Regression checks for CPU limits, independent of Docker."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("check-cpu-limits.py")


class CpuLimitsTest(unittest.TestCase):
    def run_check(self, limits, cpus="4"):
        config = {"services": {name: {"cpus": limit} for name, limit in limits.items()}}
        return subprocess.run(
            [sys.executable, str(SCRIPT), cpus],
            input=json.dumps(config), text=True, capture_output=True, check=False,
        )

    def test_four_cpu_vps(self):
        result = self.run_check({"frontend": 1.5, "postgres": 0, "minio": 0, "redis-queue": 0, "worker": 2})
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_excessive_frontend_limit_fails(self):
        result = self.run_check({"frontend": 4.5})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("frontend", result.stderr)

    def test_invalid_limits(self):
        for limit in (0, -1, "NaN", "Infinity", "bad"):
            self.assertNotEqual(self.run_check({"frontend": limit}).returncode, 0)

    def test_smaller_host_requires_override(self):
        self.assertNotEqual(self.run_check({"frontend": 3}, "2").returncode, 0)
        self.assertEqual(self.run_check({"frontend": 1.5, "worker": 1}, "2").returncode, 0)


if __name__ == "__main__":
    unittest.main()
