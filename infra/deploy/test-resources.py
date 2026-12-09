import unittest
import importlib.util
import tempfile
from pathlib import Path
from copy import deepcopy
from decimal import Decimal
from unittest.mock import patch
import resources

class ResourceTests(unittest.TestCase):
    def setUp(self):
        self.model = {"name":"landing","services":{"frontend":{"container_name":"landing-frontend","cpus":1,"mem_limit":"256m"}}}
        self.row = {"Name":"/landing-frontend","Id":"abc","Config":{"Labels":{"com.docker.compose.project":"landing","com.docker.compose.service":"frontend","com.docker.compose.oneoff":"False"}},
                    "State":{"Running":True,"Health":{"Status":"healthy"}},"HostConfig":{"NanoCpus":500000000,"Memory":128*1024**2,"MemorySwap":256*1024**2}}
    def plan(self):
        return resources.plan("landing",self.model,(Decimal(4),8*1024**3),reader=lambda _:self.row,usage=lambda _:32*1024**2)
    def test_cpu_memory_and_swap(self):
        self.assertEqual(self.plan()[0][-1],["--cpus","1","--memory",str(256*1024**2),"--memory-swap",str(384*1024**2)])
    def test_no_op(self):
        self.row["HostConfig"].update(NanoCpus=1000000000,Memory=256*1024**2)
        self.assertEqual(self.plan()[0][-1],[])
    def test_preflight(self):
        for change in ("identity","health","cpu","ram","remove"):
            with self.subTest(change=change):
                orig=deepcopy(self.row),deepcopy(self.model)
                if change=="identity": self.row["Config"]["Labels"]["com.docker.compose.project"]="cash"
                if change=="health": self.row["State"]["Health"]["Status"]="unhealthy"
                if change=="cpu": self.model["services"]["frontend"]["cpus"]=5
                if change=="ram": self.model["services"]["frontend"]["mem_limit"]="1m"
                if change=="remove": self.model["services"]["frontend"]["cpus"]=0
                with self.assertRaises(ValueError): self.plan()
                self.row,self.model=orig
    def test_unsafe_decrease(self):
        self.model["services"]["frontend"]["mem_limit"]="16m"
        with self.assertRaises(ValueError): self.plan()
    def test_no_recreation(self):
        desired=deepcopy(self.row)
        desired["HostConfig"].update(NanoCpus=1000000000,Memory=256*1024**2)
        with patch.object(resources,"inspect",side_effect=[self.row,desired]),patch.object(resources,"docker") as docker:
            resources.apply("landing",self.plan())
            docker.assert_called_once_with("update",*self.plan()[0][-1],"abc")
    def test_unmonitored_storage_requires_product_readiness(self):
        self.row["State"].pop("Health")
        self.assertFalse(resources.healthy(self.row))
        self.row["Name"] = "/order-minio"
        self.assertTrue(resources.healthy(self.row))
        self.row["State"]["OOMKilled"] = True
        self.assertFalse(resources.healthy(self.row))
    def test_units(self):
        self.assertEqual(resources.size("1.5GiB"),int(1.5*1024**3))
        self.assertEqual(resources.size("128m"),128*1024**2)
        self.assertEqual(resources.size("128MiB"),128*1024**2)


class ScannerResourceTests(unittest.TestCase):
    def setUp(self):
        self.model = {"name": "shared", "services": {"scanner": {
            "container_name": "shared-scanner", "cpus": 1, "mem_limit": "256m"}}}
        self.row = {"Name": "/shared-scanner", "Id": "abc",
                    "Config": {"Labels": {"com.docker.compose.project": "shared",
                                          "com.docker.compose.service": "scanner"}},
                    "State": {"Running": True, "Health": {"Status": "healthy"}},
                    "HostConfig": {"NanoCpus": 500000000, "Memory": 128*1024**2,
                                   "MemorySwap": 256*1024**2}}

    def plan(self):
        return resources.plan("shared", self.model, (Decimal(4), 8*1024**3),
                              reader=lambda _: self.row, usage=lambda _: 32*1024**2)

    def test_no_recreation(self):
        desired = deepcopy(self.row)
        desired["HostConfig"].update(NanoCpus=1000000000, Memory=256*1024**2)
        with patch.object(resources, "inspect", side_effect=[self.row, desired]), patch.object(resources, "docker") as docker:
            resources.apply("shared", self.plan())
            docker.assert_called_once_with("update", *self.plan()[0][-1], "abc")

    def test_scanner_requires_healthcheck(self):
        self.row["State"].pop("Health")
        with self.assertRaises(ValueError):
            self.plan()


# Exercise the data-only .env reader without a Docker daemon.
SPEC = importlib.util.spec_from_file_location(
    "scanner_config", Path(__file__).resolve().parents[1] / "scanner/config.py")
scanner_config = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(scanner_config)


class ScannerConfigTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / ".env"
        self.template = Path(__file__).resolve().parents[1] / "scanner/.env.example"
        self.capacity = (Decimal(4), 8 * 1024**3)

    def test_init_preserves_existing_file(self):
        scanner_config.initialize(self.path, self.template)
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(scanner_config.validate(self.path, self.capacity), (Decimal("1.5"), 4 * 1024**3))
        custom = "SHARED_SCANNER_CPUS=1\nSHARED_SCANNER_MEMORY=3g\n"
        self.path.write_text(custom)
        scanner_config.initialize(self.path, self.template)
        self.assertEqual(self.path.read_text(), custom)
        self.assertEqual(scanner_config.validate(self.path, self.capacity), (Decimal(1), 3 * 1024**3))

    def test_invalid_values_and_injection_fail_closed(self):
        scanner_config.initialize(self.path, self.template)
        for cpu, ram, extra in (("0", "3g", ""), ("5", "3g", ""), ("1", "9g", ""),
                                ("1", "1m", ""), ("1", "0g", ""), ("1", "3g", "COMPOSE_FILE=evil.yml\n"),
                                ("1", "3g", "SHARED_SCANNER_CPUS=2\n"), ("$(id)", "3g", "")):
            with self.subTest(cpu=cpu, ram=ram, extra=extra):
                self.path.write_text(f"SHARED_SCANNER_CPUS={cpu}\nSHARED_SCANNER_MEMORY={ram}\n{extra}")
                with self.assertRaises(ValueError):
                    scanner_config.validate(self.path, self.capacity)

    def test_insecure_file_and_symlink_rejected(self):
        scanner_config.initialize(self.path, self.template)
        self.path.chmod(0o644)
        with self.assertRaises(ValueError):
            scanner_config.validate(self.path, self.capacity)
        self.path.unlink()
        self.path.symlink_to(self.template)
        with self.assertRaises(ValueError):
            scanner_config.validate(self.path, self.capacity)


if __name__ == "__main__": unittest.main()
