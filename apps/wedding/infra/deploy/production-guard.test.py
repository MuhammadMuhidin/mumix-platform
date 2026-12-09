import copy
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("guard", Path(__file__).with_name("production-guard.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class GuardTest(unittest.TestCase):
    def setUp(self):
        self.config = {"name": "wedding", "volumes": {"postgres_data": {"name": "wedding_postgres_data"}}}
        self.before = {
            "auth": {"counts": {"users": 2, "admins": 1}},
            "order": {"counts": {"orders": 1}, "themes": {"a": {"active": True, "version": 2}}},
            "invitation": {"counts": {"invitations": 1}, "themes": {"a": {"price": 20000, "originalPrice": 40000, "version": 3}}},
            "media": {"counts": {"assets": 1}},
        }

    def test_missing_volume(self):
        with self.assertRaises(ValueError):
            guard.check_identity(self.config, set(), [], "update")

    def test_legacy_volume(self):
        with self.assertRaises(ValueError):
            guard.check_identity(self.config, {"mumix-wedding_postgres-data"}, [], "deploy")

    def test_previous_canonical_volume_blocks_fresh_deploy(self):
        with self.assertRaises(ValueError):
            guard.check_identity(self.config, {"wedding_postgres-data"}, [], "deploy")

    def test_valid_volume(self):
        guard.check_identity(self.config, {"wedding_postgres_data"}, [], "update")

    def test_minio_existing_volume_blocks_unverified_image_change(self):
        self.config["volumes"]["minio_data"] = {"name": "wedding_minio_data"}
        self.config["services"] = {"minio": {"image": "wedding-minio:new"}}
        volumes = {"wedding_postgres_data", "wedding_minio_data"}
        with self.assertRaisesRegex(ValueError, "cutover"):
            guard.check_identity(self.config, volumes, [], "update")
        old = {"Name": "/wedding-minio", "Config": {"Image": "wedding-minio:old", "Labels": {
            "com.docker.compose.project": "wedding", "com.docker.compose.service": "minio"}},
            "State": {"Running": False}, "NetworkSettings": {"Networks": {}}}
        with self.assertRaisesRegex(ValueError, "cutover"):
            guard.check_identity(self.config, volumes, [old], "update")
        old["Config"]["Image"] = "wedding-minio:new"
        guard.check_identity(self.config, volumes, [old], "update")

    def test_proxy_collision(self):
        container = {"Name": "/old", "Config": {"Labels": {}}, "State": {"Running": True},
                     "NetworkSettings": {"Networks": {"proxy": {"Aliases": ["wedding-frontend"]}}}}
        with self.assertRaises(ValueError):
            guard.check_identity(self.config, {"wedding_postgres_data"}, [container], "update")

    def test_empty_production_baseline(self):
        self.before["auth"]["counts"]["admins"] = 0
        with self.assertRaises(ValueError):
            guard.check_baseline(self.before)

    def test_empty_catalog_baseline(self):
        self.before["invitation"]["themes"].clear()
        with self.assertRaises(ValueError):
            guard.check_baseline(self.before)

    def test_reset_price(self):
        after = copy.deepcopy(self.before)
        after["invitation"]["themes"]["a"]["price"] = 75000
        with self.assertRaises(ValueError):
            guard.check_snapshots(self.before, after)

    def test_reset_status(self):
        after = copy.deepcopy(self.before)
        after["order"]["themes"]["a"]["active"] = False
        with self.assertRaises(ValueError):
            guard.check_snapshots(self.before, after)

    def test_missing_theme(self):
        after = copy.deepcopy(self.before)
        after["invitation"]["themes"].clear()
        with self.assertRaises(ValueError):
            guard.check_snapshots(self.before, after)

    def test_new_theme_inactive(self):
        after = copy.deepcopy(self.before)
        after["order"]["themes"]["b"] = {"active": False, "version": 1}
        after["invitation"]["themes"]["b"] = {"price": 75000, "originalPrice": 149000, "version": 1}
        guard.check_snapshots(self.before, after)

    def test_business_data_loss(self):
        after = copy.deepcopy(self.before)
        after["auth"]["counts"]["users"] = 0
        with self.assertRaises(ValueError):
            guard.check_snapshots(self.before, after)


if __name__ == "__main__":
    unittest.main()
