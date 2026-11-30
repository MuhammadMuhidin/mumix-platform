import unittest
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

if __name__ == "__main__": unittest.main()
