"""Bootstrap the production admin only when the actual database has none."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra"))
import ops


class AdminBootstrapTest(unittest.TestCase):
    def setUp(self):
        self.release = {"revision": "a" * 40, "schema": ["migration"]}
        for patcher in (patch.object(ops, "env", {}, create=True),
                        patch.object(ops, "image_id"),
                        patch.object(ops, "history", return_value=["migration"]),
                        patch.dict(os.environ, {}, clear=True)):
            patcher.start()
            self.addCleanup(patcher.stop)

    @patch.object(ops, "dc")
    @patch.object(ops, "admin_credentials")
    @patch.object(ops, "sql", return_value="yes")
    def test_existing_admin_never_prompts_or_writes(self, query, credentials, dc):
        ops.bootstrap_admin(self.release)
        credentials.assert_not_called()
        dc.assert_not_called()

    @patch.object(ops, "dc")
    @patch.object(ops, "sql", return_value="no")
    def test_new_admin_passes_password_only_via_stdin(self, query, dc):
        with patch.dict(os.environ, ADMIN_EMAIL="fixture@example.invalid", ADMIN_PASSWORD="synthetic-fixture-only"):
            ops.bootstrap_admin(self.release)
            self.assertNotIn("ADMIN_PASSWORD", os.environ)
        dc.assert_called_once_with("run", "--rm", "-T", "--no-deps", "migrate",
                                   "node_modules/.bin/tsx", "scripts/admin.ts", "bootstrap",
                                   "fixture@example.invalid", input="synthetic-fixture-only", text=True)
        self.assertNotIn("ADMIN_PASSWORD", ops.env)

    @patch.object(ops, "dc")
    @patch.object(ops, "sql", return_value="unknown")
    def test_unknown_admin_status_fails_closed(self, query, dc):
        with self.assertRaises(SystemExit):
            ops.bootstrap_admin(self.release)
        dc.assert_not_called()

    @patch.object(ops.sys.stdin, "isatty", return_value=False)
    def test_noninteractive_missing_credentials_fails(self, tty):
        with self.assertRaisesRegex(SystemExit, "terminal interaktif"):
            ops.admin_credentials()

    @patch.object(ops.sys.stderr, "isatty", return_value=True)
    @patch.object(ops.sys.stdin, "isatty", return_value=True)
    @patch("builtins.input", return_value="fixture@example.invalid")
    @patch.object(ops.getpass, "getpass", return_value="synthetic-fixture-only")
    def test_interactive_uses_hidden_password_prompt(self, password, email, tty, stderr_tty):
        self.assertEqual(ops.admin_credentials(), ("fixture@example.invalid", "synthetic-fixture-only"))
        self.assertEqual(password.call_count, 2)

    @patch.object(ops, "dc")
    @patch.object(ops, "sql")
    def test_schema_mismatch_blocks_bootstrap(self, query, dc):
        ops.history.return_value = ["different"]
        with self.assertRaises(SystemExit):
            ops.bootstrap_admin(self.release)
        query.assert_not_called()
        dc.assert_not_called()
