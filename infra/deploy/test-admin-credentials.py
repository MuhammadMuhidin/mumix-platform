import os
import unittest
from unittest.mock import patch
import admin_credentials as admin


class Credentials(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {}, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)

    def validate(self, identity, password):
        return True

    def prompt(self, identity, answers, *, reset=False):
        with patch.object(admin.sys.stdin, "isatty", return_value=True), \
             patch.object(admin.sys.stderr, "isatty", return_value=True), \
             patch("builtins.input", return_value=identity), \
             patch.object(admin.getpass, "getpass", side_effect=answers) as ask:
            result = (admin.read_reset if reset else admin.read_bootstrap)(validate=self.validate)
            self.assertEqual(ask.call_count, 2)
            return result

    def test_interactive_bootstrap(self):
        self.assertEqual(self.prompt("Admin@example.invalid", ["fixture-password-123"] * 2),
                         ("admin@example.invalid", "fixture-password-123"))

    def test_mismatch(self):
        with self.assertRaisesRegex(SystemExit, "Konfirmasi"):
            self.prompt("admin@example.invalid", ["fixture-password-123", "fixture-password-456"])

    def test_short_password(self):
        with self.assertRaises(SystemExit):
            self.prompt("admin@example.invalid", ["short"] * 2)

    def test_bootstrap_environment(self):
        os.environ.update(ADMIN_EMAIL="admin@example.invalid", ADMIN_PASSWORD="fixture-password-123")
        with patch.object(admin.getpass, "getpass") as ask:
            self.assertEqual(admin.read_bootstrap(validate=self.validate),
                             ("admin@example.invalid", "fixture-password-123"))
            ask.assert_not_called()
        self.assertNotIn("ADMIN_PASSWORD", os.environ)

    def test_legacy_username(self):
        os.environ.update(ADMIN_USERNAME="legacy-admin", ADMIN_PASSWORD="fixture-password-123")
        self.assertEqual(admin.read_bootstrap(validate=self.validate)[0], "legacy-admin")

    def test_reset_ignores_environment(self):
        os.environ.update(ADMIN_EMAIL="old@example.invalid", ADMIN_PASSWORD="fixture-old-password")
        self.assertEqual(self.prompt("legacy-admin", ["fixture-password-123"] * 2, reset=True)[0], "legacy-admin")
        self.assertNotIn("ADMIN_PASSWORD", os.environ)

    def test_noninteractive_fails_closed(self):
        with patch.object(admin.sys.stdin, "isatty", return_value=False):
            with self.assertRaisesRegex(SystemExit, "terminal interaktif"):
                admin.read_bootstrap(validate=self.validate)


if __name__ == "__main__":
    unittest.main()
