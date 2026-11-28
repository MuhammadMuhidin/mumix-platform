"""Keputusan preflight Compose sebelum menyentuh volume rilis."""
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra"))
import ops


class UpgradeTest(unittest.TestCase):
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
        self.current = dict(schema=["a"], services={"cash-postgres": "db-old", "minio": "store"})
        self.wanted = self.current["services"].copy()
        self.ids = {"cash-postgres": "db-cid", "minio": "store-cid"}

    def dc(self, command, option, service, **kwargs):
        values = self.wanted if command == "config" else self.ids
        return subprocess.CompletedProcess([], 0, stdout=values[service])

    def preflight(self, expected, installed=None):
        with patch.object(ops, "project", "mumix-cash-drill-test", create=True), \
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
    def test_missing_container_or_volume_blocks_upgrade(self, run, backup):
        self.ids["minio"] = ""
        self.assertFalse(self.preflight(["a"]))
        with self.assertRaises(SystemExit):
            self.preflight(["a", "b"])
        run.side_effect = subprocess.CalledProcessError(1, "volume inspect")
        with self.assertRaises(subprocess.CalledProcessError):
            self.preflight(["a"])
        backup.assert_not_called()
