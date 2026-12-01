import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from adapters import layout, inspect_services, VOLUMES


def service(product, name, running=True):
    return {"Id": "a" * 64, "Image": "sha256:fixture",
            "Config": {"Labels": {"com.docker.compose.project": product, "com.docker.compose.service": name}},
            "State": {"Running": running, "Health": {"Status": "healthy"}},
            "Mounts": [{"Destination": "/var/lib/postgresql/data" if name == "postgres" else "/data",
                        "Type": "volume", "Name": VOLUMES[product].get(name, product + "_" + name)}]}


class AdapterTest(unittest.TestCase):
    def test_layouts(self):
        self.assertEqual(layout("booking", {})["bucket"], "booking-private")
        self.assertEqual(layout("order", {"STORAGE_BUCKET": "order-menu"})["databases"], ["order"])
        self.assertEqual(layout("cash", {"STORAGE_BUCKET": "cash-private"})["user"], "postgres")
        env = {k + "_DB_NAME": k.lower() for k in ("AUTH", "ORDER", "INVITATION", "MEDIA")}
        self.assertEqual(len(layout("wedding", env)["databases"]), 4)
        env["AUTH_DB_NAME"] = "order"
        with self.assertRaises(ValueError):
            layout("wedding", env)

    def test_reject_writer_and_cross_product(self):
        rows = [service("order", "postgres"), service("order", "minio"), service("order", "frontend", False)]
        self.assertEqual(set(inspect_services("order", rows)), {"postgres", "minio"})
        rows[-1]["State"]["Running"] = True
        with self.assertRaises(ValueError):
            inspect_services("order", rows)
        rows[-1]["State"]["Running"] = False
        rows[0]["Mounts"][0]["Name"] = "cash_postgres"
        with self.assertRaises(ValueError):
            inspect_services("order", rows)


if __name__ == "__main__":
    unittest.main()
