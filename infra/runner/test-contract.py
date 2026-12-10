"""Local tests: validate fail-closed Compose contract and shell syntax without Docker."""
import copy
import importlib.util
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("validator", ROOT / "validate-compose.py")
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)

def fixture():
    specs = {
        "runner": (1, 3072, 512, "1001:1001"),
        "postgres": (0.5, 512, 128, "70:70"),
        "redis": (0.1, 128, 64, "999:1000"),
    }
    services = {}
    for name, (cpu, mib, pids, user) in specs.items():
        services[name] = {
            "container_name": "mumix-ci-" + name, "user": user, "read_only": True,
            "cap_drop": ["ALL"], "security_opt": ["no-new-privileges:true"],
            "cpus": cpu, "mem_limit": mib * 1024**2, "memswap_limit": mib * 1024**2,
            "pids_limit": pids, "restart": "no",
            "logging": {"driver": "local", "options": {"max-size": "5m", "max-file": "2"}},
        }
    services["runner"].update(
        networks={"ci": None}, image="mumix-ci-runner:local",
        sysctls={"net.ipv6.conf.all.disable_ipv6": "1", "net.ipv6.conf.default.disable_ipv6": "1"},
        tmpfs=["/home/runner:rw,exec,nosuid,nodev,size=2560m,uid=1001,gid=1001,mode=0700", "/tmp:rw,exec,nosuid,nodev,size=256m,uid=1001,gid=1001,mode=1777"],
    )
    services["postgres"].update(
        network_mode="service:runner", image="fixture@sha256:example",
        command=["postgres", "-c", "listen_addresses=127.0.0.1"],
        tmpfs=["/var/lib/postgresql/data:rw,nosuid,nodev,size=256m,uid=70,gid=70,mode=0700", "/var/run/postgresql:rw,nosuid,nodev,size=8m,uid=70,gid=70,mode=0770", "/tmp:rw,nosuid,nodev,size=16m,uid=70,gid=70,mode=1777"],
    )
    services["redis"].update(
        network_mode="service:runner", image="fixture@sha256:example",
        command=["redis-server", "--bind", "127.0.0.1"],
        tmpfs=["/data:rw,nosuid,nodev,size=16m,uid=999,gid=1000,mode=0700"],
    )
    return {"name": "mumix-ci", "services": services, "networks": {"ci": {
        "name": "mumix-ci-net", "driver": "bridge", "enable_ipv6": False,
        "driver_opts": {"com.docker.network.bridge.name": "br-mumix-ci"},
    }}}

class Contract(unittest.TestCase):
    def test_accepts_expected_shape(self):
        validator.validate(fixture())

    def test_rejects_unsafe_changes(self):
        mutations = [
            ("runner", "privileged", True), ("runner", "volumes", ["/var/run/docker.sock:/var/run/docker.sock"]),
            ("runner", "ports", ["8080:80"]), ("runner", "user", "0:0"),
            ("runner", "read_only", False), ("runner", "cap_add", ["SYS_ADMIN"]),
            ("runner", "network_mode", "host"), ("runner", "environment", {"PRODUCTION_SECRET": "fixture"}),
            ("runner", "mem_limit", 4096 * 1024**2), ("runner", "memswap_limit", 0),
            ("runner", "cpus", 2), ("runner", "pids_limit", 0),
            ("runner", "tmpfs", ["/home/runner:rw"]), ("runner", "sysctls", {}),
            ("postgres", "network_mode", "host"), ("postgres", "command", ["postgres"]),
            ("redis", "image", "redis:latest"), ("redis", "ports", ["6379:6379"]),
            ("redis", "restart", "always"),
        ]
        for service, field, value in mutations:
            with self.subTest(service=service, field=field):
                candidate = copy.deepcopy(fixture())
                candidate["services"][service][field] = value
                with self.assertRaises(ValueError):
                    validator.validate(candidate)

    def test_rejects_production_network(self):
        candidate = fixture()
        candidate["networks"]["ci"]["external"] = True
        with self.assertRaises(ValueError):
            validator.validate(candidate)

    def test_shell_syntax(self):
        files = sorted(ROOT.glob("*.sh")) + [ROOT.parents[1] / "apps/order/tests/integration/run.sh"]
        self.assertGreaterEqual(len(files), 6)
        for path in files:
            with self.subTest(file=path.name):
                result = subprocess.run(["bash", "-n", str(path)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)

if __name__ == "__main__":
    unittest.main()
