"""Keputusan preflight Compose sebelum menyentuh volume rilis."""
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra"))
import ops


class UpgradeTest(unittest.TestCase):
    def test_same_revision_update_preserves_native_recovery(self):
        revision = "a" * 40
        with patch.object(ops, "record", {"current": {"revision": revision}}, create=True), \
             patch.object(ops, "deploy") as deploy, patch.object(ops, "verify") as verify:
            for schema_match in (False, True):
                ops.rollout("update", revision, require_schema_match=schema_match)
                deploy.assert_called_with(require_schema_match=schema_match, create_admin=False)
            verify.assert_not_called()

    def test_same_revision_deploy_verifies_before_bootstrap(self):
        revision = "a" * 40
        current = {"revision": revision}
        with patch.object(ops, "record", {"current": current}, create=True), \
             patch.object(ops, "project", "cash", create=True), \
             patch.object(ops, "deploy") as deploy, patch.object(ops, "verify") as verify, \
             patch.object(ops, "bootstrap_admin") as admin:
            ops.rollout("deploy", revision)
            verify.assert_called_once_with()
            admin.assert_called_once_with(current)
            deploy.assert_not_called()
            with self.assertRaises(SystemExit):
                ops.rollout("deploy", "b" * 40)
            deploy.assert_not_called()

    def test_production_ingress_is_fixed_and_isolated_projects_do_not_join(self):
        for settings in ({}, {"PROXY_NETWORK": ""}, {"PROXY_NETWORK": "proxy"}):
            self.assertEqual(ops.compose_command("cash", settings)[-4:],
                             ["-f", "docker-compose.runtime.yml", "-f", "docker-compose.prod.yml"])
        for project in ("cash-drill-test", "cash-restore-test"):
            self.assertEqual(ops.compose_command(project, {})[-2:],
                             ["-f", "docker-compose.runtime.yml"])
            with self.assertRaises(SystemExit):
                ops.compose_command(project, {"PROXY_NETWORK": "proxy"})
        with self.assertRaises(SystemExit):
            ops.compose_command("cash", {"PROXY_NETWORK": "custom"})

    def test_compose_database_passwords_remain_required_variables(self):
        root = Path(__file__).resolve().parents[2]
        for filename, roles in (
            ("docker-compose.yml", ("CONTROL", "TENANT", "PUBLIC")),
            ("docker-compose.runtime.yml", ("MIGRATOR",)),
        ):
            content = (root / filename).read_text()
            for role in roles:
                self.assertIn("postgresql://cash_" + role.lower() + ":${" + role + "_PASSWORD:?}@${COMPOSE_PROJECT_NAME:-cash}-postgres:5432/cash", content)

    def test_frontend_dependency_hosts_are_project_scoped(self):
        content = (Path(__file__).resolve().parents[2] / "docker-compose.yml").read_text()
        for service in ("postgres", "minio"):
            self.assertIn("container_name: ${COMPOSE_PROJECT_NAME:-cash}-" + service, content)
        self.assertIn("CLAMAV_HOST: shared-scanner", content)
        self.assertNotIn("\n  scanner:", content)
        production = (Path(__file__).resolve().parents[2] / "docker-compose.prod.yml").read_text()
        self.assertIn("CLAMAV_HOST: shared-scanner", production)
        self.assertNotIn("local-scanner", production)
        self.assertIn("name: shared_scanner", production)
        self.assertIn("STORAGE_ENDPOINT: http://${COMPOSE_PROJECT_NAME:-cash}-minio:9000", content)
        self.assertNotIn("@postgres:5432/cash", content)

    @patch.object(ops.subprocess, "run")
    def test_compose_and_docker_share_selected_environment(self, invoke):
        with patch.object(ops, "env", {"PATH": "/usr/bin"}, create=True), \
                patch.object(ops, "compose", ["docker", "compose"], create=True):
            ops.dc("ps")
            ops.run(["docker", "volume", "inspect", "example"], check=False)
        self.assertEqual([call.kwargs["env"] for call in invoke.call_args_list],
                         [{"PATH": "/usr/bin"}, {"PATH": "/usr/bin"}])
        self.assertFalse(invoke.call_args.kwargs["check"])

    def setUp(self):
        self.current = dict(schema=["a"], services={"postgres": "db-old", "minio": "store"})
        self.wanted = self.current["services"].copy()
        self.ids = {"postgres": "db-cid", "minio": "store-cid"}

    def dc(self, command, option, service, **kwargs):
        values = self.wanted if command == "config" else self.ids
        return subprocess.CompletedProcess([], 0, stdout=values[service])

    def preflight(self, expected, installed=None):
        with patch.object(ops, "project", "cash-drill-test", create=True), \
                patch.object(ops, "dc", side_effect=self.dc), \
                patch.object(ops, "output", side_effect=lambda cmd: "db-old" if cmd[-1] == "db-cid" else "store"), \
                patch.object(ops, "history", return_value=installed or ["a"]):
            return ops.existing_services(self.current, expected)

    @patch.object(ops, "backup")
    @patch.object(ops, "run")
    def test_engine_or_schema_change_backs_up_first(self, run, backup):
        self.assertFalse(self.preflight(["a"]))
        backup.assert_not_called()
        self.assertFalse(self.preflight(["a", "b"], installed=["a", "b"]))
        self.assertTrue(self.preflight(["a", "b"]))
        self.wanted["minio"] = "store-new"
        self.assertTrue(self.preflight(["a"]))
        self.assertEqual(backup.call_count, 2)
        backup.assert_called_with(resume=False)

    @patch.object(ops, "backup")
    @patch.object(ops, "run")
    def test_production_engine_switch_requires_separate_cutover(self, run, backup):
        self.wanted["minio"] = "store-new"
        with patch.object(ops, "project", "cash", create=True), \
                patch.object(ops, "dc", side_effect=self.dc), \
                patch.object(ops, "output", side_effect=lambda cmd: "db-old" if cmd[-1] == "db-cid" else "store"):
            with self.assertRaisesRegex(SystemExit, "Cutover engine produksi"):
                ops.existing_services(self.current, ["a"])
        backup.assert_not_called()
        self.assertFalse(any(call.args[0][:2] == ["docker", "start"] for call in run.call_args_list))

    @patch.object(ops, "backup")
    @patch.object(ops, "run")
    def test_missing_container_or_volume_blocks_upgrade(self, run, backup):
        self.ids["minio"] = ""
        self.assertFalse(self.preflight(["a"]))
        with self.assertRaises(SystemExit):
            self.preflight(["a", "b"])
        run.side_effect = subprocess.CalledProcessError(1, "volume inspect")
        with self.assertRaises(subprocess.CalledProcessError):
            self.preflight(["a"])
        backup.assert_not_called()
