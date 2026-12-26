"""Regression tests for the source-only migration contract."""
import contextlib
import hashlib
import importlib.util
import io
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "migration_contract", Path(__file__).with_name("check-migrations.py")
)
contract = importlib.util.module_from_spec(spec)
spec.loader.exec_module(contract)


class MigrationContractTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git("init", "-q")
        self.git("config", "user.email", "ci@example.invalid")
        self.git("config", "user.name", "Test fixture")
        for group, directory in contract.GROUPS.items():
            suffix = "0001_initial.sql" if group in ("booking", "kos", "laundry", "absen") else "0001_initial/migration.sql"
            self.write(directory + "/" + suffix, "SELECT 1;\n")
        self.manifest()
        self.commit()
        self.base = self.git("rev-parse", "HEAD").strip()

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.root), *args], text=True)

    def write(self, path, content):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content)

    def manifest(self):
        cash = self.root / "apps/cash"
        lines = [
            hashlib.sha256(p.read_bytes()).hexdigest() + "  " + p.relative_to(cash).as_posix()
            for p in sorted(cash.glob("prisma/migrations/*/migration.sql"))
        ]
        self.write("apps/cash/infra/migrations.sha256", "\n".join(lines) + "\n")

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")

    def check(self):
        with contextlib.redirect_stdout(io.StringIO()):
            contract.check(self.root, self.base)

    def test_new_product_initial_history_and_subsequent_immutability(self):
        path = 'apps/kos/db/migrations/0001_initial.sql'
        self.git('rm', path)
        self.commit()
        self.base = self.git('rev-parse', 'HEAD').strip()
        self.write(path, 'SELECT 1;\n')
        self.commit()
        self.check()
        self.base = self.git('rev-parse', 'HEAD').strip()
        self.write(path, 'SELECT 2;\n')
        self.commit()
        with self.assertRaisesRegex(ValueError, 'existing migration changed'):
            self.check()

    def test_unchanged(self):
        self.check()

    def test_append_with_manifest(self):
        self.write("apps/cash/prisma/migrations/0002_new/migration.sql", "SELECT 2;\n")
        self.manifest()
        self.commit()
        self.check()

    def test_missing_manifest_entry(self):
        self.write("apps/cash/prisma/migrations/0002_new/migration.sql", "SELECT 2;\n")
        self.commit()
        with self.assertRaisesRegex(ValueError, "migrations.sha256"):
            self.check()

    def test_changed_existing_migration(self):
        self.write("apps/order/prisma/migrations/0001_initial/migration.sql", "SELECT 2;\n")
        self.commit()
        with self.assertRaisesRegex(ValueError, "existing migration changed"):
            self.check()

    def test_deleted_migration(self):
        path = "apps/booking/db/migrations/"
        (self.root / (path + "0001_initial.sql")).unlink()
        self.write(path + "0002_new.sql", "SELECT 2;\n")
        self.commit()
        with self.assertRaisesRegex(ValueError, "ordered prefix"):
            self.check()

    def test_inserted_older_migration(self):
        self.write("apps/order/prisma/migrations/0000_early/migration.sql", "SELECT 0;\n")
        self.commit()
        with self.assertRaisesRegex(ValueError, "ordered prefix"):
            self.check()

    def test_incorrect_manifest_checksum(self):
        self.write("apps/cash/infra/migrations.sha256", "0" * 64 + "  prisma/migrations/0001_initial/migration.sql\n")
        self.commit()
        with self.assertRaisesRegex(ValueError, "migrations.sha256"):
            self.check()


if __name__ == "__main__":
    unittest.main()
