"""Exercise operation boundaries against a disposable Docker command fixture."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
BEFORE = "sha256:" + "1" * 64
AFTER = "sha256:" + "2" * 64

DOCKER = r'''#!/usr/bin/env python3
import json
import os
from pathlib import Path
import sys

base = Path(__file__).parent
config = json.loads((base / "scenario.json").read_text())
args = sys.argv[1:]
project = os.environ.get("COMPOSE_PROJECT_NAME")
# Record only non-sensitive fixture data.
with (base / "calls").open("a") as stream:
    stream.write(json.dumps([project, args]) + "\n")
if args[:2] == ["volume", "ls"]:
    print("wedding_postgres-data")
elif args[:2] == ["ps", "-aq"]:
    pass
elif args[0] == "compose":
    if "config" in args and "--format" in args:
        print(json.dumps(config["compose"]))
    elif "ps" in args and ("-aq" in args or "--quiet" in args):
        print(project + "-" + args[-1])
    elif "_prisma_migrations" in " ".join(args):
        domain = next(x.split("=", 1)[1] for x in args if x.startswith("DB_NAME="))
        query = args[-1]
        history = config["history"][domain]
        if "to_regclass" in query:
            print("t")
        elif "count(*)" in query:
            print("0")
        elif "checksum" in query:
            for name, digest in history:
                print(name + "\t" + digest)
            if config.get("extra_migration"):
                print("999999_future\t" + "9" * 64)
        else:
            print("\n".join(name for name, _ in history))
elif args[0] == "inspect":
    if args[-2] == "{{.Name}}":
        print("/" + args[-1])
    elif args[-2] == "{{.Image}}":
        print(config["active_image"])
    elif "Health" in args[-2]:
        print("healthy")
elif args[:2] == ["image", "inspect"] and "--format" in args:
    print(config["target_image"])
'''


class OperationsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.fixture = Path(self.temp.name)
        self.scenario = self.fixture / "scenario.json"
        (self.fixture / "docker").write_text(DOCKER)
        (self.fixture / "docker").chmod(0o700)
        self.env = {"PATH": str(self.fixture) + ":" + os.environ["PATH"], "HOME": self.temp.name}
        domains = ("auth", "order", "invitation", "media")
        history = {}
        postgres = {}
        for domain in domains:
            migrations = ROOT / f"apps/wedding/services/{domain}-service/prisma/migrations"
            history[domain] = [(path.parent.name, hashlib.sha256(path.read_bytes()).hexdigest())
                               for path in sorted(migrations.glob("*/migration.sql"))]
            for name, value in (("USER", domain + "_owner"), ("NAME", domain), ("PASSWORD", "synthetic")):
                postgres[f"{domain.upper()}_DB_{name}"] = value
        self.config = dict(active_image=BEFORE, target_image=AFTER, history=history,
                           compose={"name": "wedding", "volumes": {"postgres-data": {"name": "wedding_postgres-data"}},
                                    "services": {"postgres": {"environment": postgres}}})
        self.scenario.write_text(json.dumps(self.config))

    def run_make(self, action, product, root=ROOT, **env):
        return subprocess.run(["make", action, f"PRODUCT={product}"], cwd=root,
                              env=self.env | env, capture_output=True, text=True, timeout=30)

    def calls(self):
        path = self.fixture / "calls"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def test_explicit_product_and_compose_identity(self):
        self.assertNotEqual(self.run_make("restart", "").returncode, 0)
        self.assertNotEqual(self.run_make("restart", "wedding", COMPOSE_PROJECT_NAME="cash").returncode, 0)
        self.assertNotEqual(self.run_make("config", "landing", COMPOSE_FILE="another.yml").returncode, 0)
        self.assertEqual(self.calls(), [])

    def test_cash_only_change_never_updates_wedding(self):
        root = self.fixture / "repo"
        (root / "apps/wedding").mkdir(parents=True)
        (root / "apps/cash").mkdir()
        shutil.copy(ROOT / "Makefile", root)
        shutil.copytree(ROOT / "infra/deploy", root / "infra/deploy")
        (root / "apps/wedding/file").write_text("wedding\n")
        cash = root / "apps/cash/file"
        cash.write_text("cash v1\n")

        def git(*args):
            return subprocess.check_output(["git", "-c", "user.name=Test", "-c", "user.email=test@example.test", *args],
                                           cwd=root, env=self.env, text=True).strip()

        git("init", "-q")
        git("add", ".")
        git("commit", "-qm", "baseline")
        baseline = git("rev-parse", "HEAD")
        cash.write_text("cash v2\n")
        git("commit", "-qam", "cash only")
        result = self.run_make("update", "wedding", root, DEPLOYED_REVISION=baseline)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls(), [])

    def test_landing_rollback_retains_active_image_and_touches_only_frontend(self):
        target = "mumix-store-frontend:rollback-" + AFTER.removeprefix("sha256:")
        result = self.run_make("rollback", "landing", ROLLBACK_IMAGE=target)
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.calls()
        self.assertTrue(all(project == "mumix" for project, _ in calls))
        self.assertIn(["mumix", ["image", "tag", BEFORE, "mumix-store-frontend:rollback-" + "1" * 64]], calls)
        self.assertIn(["mumix", ["compose", "up", "-d", "--wait", "--no-build", "--pull", "never", "frontend"]], calls)

    def test_landing_rollback_rejects_mismatched_image_id(self):
        target = "mumix-store-frontend:rollback-" + "3" * 64
        self.assertNotEqual(self.run_make("rollback", "landing", ROLLBACK_IMAGE=target).returncode, 0)
        self.assertFalse(any(args[:2] in (["compose", "up"], ["image", "tag"]) for _, args in self.calls()))

    def test_wedding_restart_excludes_data_services(self):
        result = self.run_make("restart", "wedding")
        self.assertEqual(result.returncode, 0, result.stderr)
        restarted = [args for _, args in self.calls() if args[:2] == ["compose", "restart"]]
        self.assertEqual(restarted, [["compose", "restart", "--no-deps", "core", "backend", "worker", "frontend"]])

    def test_wedding_rollback_checks_history_before_app_recreate(self):
        previous = subprocess.check_output(["git", "rev-parse", "HEAD^1"], cwd=ROOT, text=True).strip()
        result = self.run_make("rollback", "wedding", ROLLBACK_REVISION=previous)
        self.assertEqual(result.returncode, 0, result.stderr)
        commands = [args for _, args in self.calls()]
        first_stop = commands.index(["compose", "stop", "frontend"])
        self.assertEqual(sum("checksum" in command[-1] for command in commands[:first_stop]), 4)
        self.assertEqual([command for command in commands if command[:2] == ["compose", "up"]], [
            ["compose", "up", "-d", "--no-deps", "--no-build", "--pull", "never", "--wait", "core", "backend", "worker"],
            ["compose", "up", "-d", "--no-deps", "--no-build", "--pull", "never", "--wait", "frontend"],
        ])

    def test_wedding_extra_migration_blocks_rollback(self):
        self.config["extra_migration"] = True
        self.scenario.write_text(json.dumps(self.config))
        previous = subprocess.check_output(["git", "rev-parse", "HEAD^1"], cwd=ROOT, text=True).strip()
        result = self.run_make("rollback", "wedding", ROLLBACK_REVISION=previous)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum migrasi", result.stderr)
        self.assertFalse(any(args[:2] in (["compose", "stop"], ["compose", "up"]) for _, args in self.calls()))

    def test_cash_restart_requires_live_image_matching_release(self):
        state = self.fixture / "cash"
        subprocess.run(["python3", "infra/configure.py"], cwd=ROOT / "apps/cash",
                       env=self.env | {"CASH_STATE_ROOT": str(self.fixture)}, check=True, stdout=subprocess.DEVNULL)
        config = state / "stack.env"
        settings = config.read_text()
        for service in ("APP", "DB", "STORAGE", "SCANNER"):
            settings = settings.replace(f"{service}_CPUS=\n", f"{service}_CPUS=1\n")
            settings = settings.replace(f"{service}_MEMORY=\n", f"{service}_MEMORY=256m\n")
        config.write_text(settings)
        release = state / "release.json"
        release.write_text(json.dumps({"current": {"revision": "a" * 40, "image": AFTER}}))
        wrong_image = self.run_make("restart", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(wrong_image.returncode, 0)
        self.assertFalse(any("restart" in args for _, args in self.calls()))
        release.write_text(json.dumps({"current": {"revision": "a" * 40, "image": BEFORE}}))
        result = self.run_make("restart", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(all(project == "cash" for project, _ in self.calls()))
        self.assertEqual([args[-3:] for _, args in self.calls() if "restart" in args],
                         [["restart", "--no-deps", "frontend"]])


if __name__ == "__main__":
    unittest.main()
