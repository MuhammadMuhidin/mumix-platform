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
if Path(sys.argv[0]).name == "curl":
    print(config.get("public_status", "200"), end="")
elif args[0] == "info":
    print("8")
elif args[:2] == ["volume", "ls"] and "--format" in args:
    print("\n".join(config.get("volumes", ["wedding_postgres_data"])))
elif args[:2] == ["ps", "-aq"]:
    pass
elif args[:2] == ["ps", "--quiet"] and config.get("wedding_backup_failure"):
    service = args[-1].split("=")[-1]
    if service in ("frontend", "worker"):
        print(("a" if service == "frontend" else "b") * 64)
elif args[0] == "exec" and "pg_dump" in args and "--version" not in args and config.get("wedding_backup_failure"):
    sys.exit(1)
elif args[:2] == ["network", "inspect"] and "--format" in args:
    print("false wrong-project scanner" if config.get("bad_scanner_network") else ("false shared scanner_updates" if args[-1] == "shared_scanner_updates" else "true shared scanner"))
elif args[:2] == ["volume", "inspect"] and args[-1] == "shared_scanner_signatures":
    if "--format" in args:
        print("shared scanner_signatures")
elif args[:2] == ["volume", "inspect"] and args[-1] in ("cash_postgres", "cash_objects", "cash_signatures"):
    sys.exit(0 if args[-1] in config.get("volumes", []) else 1)
elif args[:2] == ["container", "inspect"] and args[-1] == "shared-scanner":
    if "--format" in args:
        print("shared scanner")
elif args[0] == "compose":
    if "--project-name" in args and "shared" in args and "ps" in args:
        print("fixture-scanner")
    elif "config" in args and "--format" in args:
        print(json.dumps(config["compose"]))
    elif "config" in args and "--images" in args:
        print("fixture/" + args[-1])
    elif "ps" in args and "--services" in args:
        print("\n".join(config.get("running", ["postgres", "redis-queue", "minio"])))
    elif "ps" in args and ("-aq" in args or "--quiet" in args):
        print(project + "-" + args[-1])
    elif "api/health/ready" in " ".join(args):
        sys.exit(config.get("readiness_exit", 0))
    elif "-f" in args and any(x.startswith("allowed=") for x in args):
        domain = next(x.split("=", 1)[1] for x in args if x.startswith("DB_NAME="))
        sql = sys.stdin.read()
        if "pg_has_role(" not in sql or "has_any_column_privilege(" not in sql:
            sys.exit(1)
        print("f" if config.get("bad_wedding_boundary") == domain else "t")
    elif "_prisma_migrations" in " ".join(args):
        if project == "cash":
            query = args[-1]
            if "to_regclass" in query:
                print("_prisma_migrations")
            elif "count(*)" in query:
                print("0")
            else:
                print("\n".join(config["cash_history"]))
            sys.exit(0)
        domain = next(x.split("=", 1)[1] for x in args if x.startswith("DB_NAME="))
        query = args[-1]
        history = config["history"][domain]
        if "SELECT EXISTS" in query or "to_regclass" in query:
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
    elif "json_build_object" in " ".join(args):
        print(json.dumps({"counts": {"admins": 1}, "themes": {"fixture": {"active": True}}}))
elif args[0] == "inspect":
    if args[1:] == ["--type", "container", "wedding-postgres"]:
        print(json.dumps([{"Config":{"Labels":{"com.docker.compose.project":"wedding",
                                                "com.docker.compose.service":"postgres"}},
                           "State":{"Running":True},"Id":"c" * 64}]))
    elif args[-2].startswith("{{.State.Status}} "):
        print("running healthy")
    elif args[-2] == "{{.Name}}":
        print("/" + args[-1])
    elif args[-2] == "{{.Image}}":
        print(config["active_image"])
    elif args[-2] == "{{.Config.Image}}":
        print(config.get("prior_image", "fixture/" + args[-1].removeprefix(project + "-")))
    elif args[-2].startswith("{{.Name}} {{.State.Status}}"):
        state = "unhealthy" if config.get("unhealthy") == args[-1] else "healthy"
        print("/" + args[-1] + " running " + state)
    elif args[-2] == "{{len .HostConfig.PortBindings}}":
        print("0")
    elif args[-2] == "{{.Config.User}}":
        print("clamav")
    elif "com.docker.compose.project" in args[-2]:
        print("shared scanner")
    elif "Health" in args[-2]:
        print("unhealthy" if config.get("bad_scanner_health") and args[-1]=="fixture-scanner" else "healthy")
elif args[0] == "build":
    sys.exit(config.get("build_exit", 0))
elif args[:2] == ["image", "inspect"] and "--format" not in args:
    sys.exit(1 if config.get("missing_image") else 0)
elif args[:2] == ["image", "inspect"] and "--format" in args:
    image = config["target_image"]
    print(image + " " + args[-1].split(":")[-1] if "org.opencontainers.image.revision" in args[-2] else image)
'''


class OperationsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.fixture = Path(self.temp.name)
        self.scenario = self.fixture / "scenario.json"
        (self.fixture / "docker").write_text(DOCKER)
        (self.fixture / "docker").chmod(0o700)
        (self.fixture / "curl").symlink_to(self.fixture / "docker")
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
        # Model the resolved Wedding Compose services, including shared image aliases.
        services = {
            "frontend": {"image": "fixture/frontend"},
            "worker": {"image": "fixture/worker"},
            "postgres": {"image": "fixture/postgres", "environment": postgres},
            "redis-queue": {"image": "fixture/redis"},
            "minio": {"image": "fixture/minio"},
            "storage-init": {"image": "fixture/minio"},
        }
        self.config = dict(active_image=BEFORE, target_image=AFTER, history=history,
                           compose={"name": "wedding", "volumes": {"postgres_data": {"name": "wedding_postgres_data"}},
                                    "services": services})
        self.scenario.write_text(json.dumps(self.config))

    def run_make(self, action, product, root=ROOT, **env):
        # Pinned product operations are exercised without pulling a remote;
        # the Make-level pull is covered by test-make-contract.py.
        command = ["bash", "infra/deploy/product.sh", product, action] if action == "update" else ["make", action, f"PRODUCT={product}"]
        return subprocess.run(command, cwd=root,
                              env=self.env | env, capture_output=True, text=True, timeout=30)

    def calls(self):
        path = self.fixture / "calls"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def release_checkout(self, product):
        root = self.fixture / "release"
        shutil.copytree(ROOT / "apps" / product, root / "apps" / product,
                        ignore=shutil.ignore_patterns(".env", ".local", "node_modules", ".next", "__pycache__"))
        shutil.copy(ROOT / "Makefile", root)
        shutil.copytree(ROOT / "infra/deploy", root / "infra/deploy")
        shutil.copytree(ROOT / "infra/scanner", root / "infra/scanner")
        subprocess.run(["git", "init", "-q"], cwd=root, check=True)
        subprocess.run(["git", "add", "."], cwd=root, check=True)
        subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=test@example.test",
                        "commit", "-qm", "Product fixture"], cwd=root, check=True)
        (root / ".git/info/exclude").write_text("/.env.smtp\n/.env.smtp.*\n")
        (root / ".env.smtp").write_text((ROOT / ".env.smtp.example").read_text().replace(
            "SMTP_PASSWORD=\n", "SMTP_PASSWORD=fixture000000000\n"))
        (root / ".env.smtp").chmod(0o600)
        for index, name in enumerate(("wedding", "order", "booking", "cash"), start=1):
            key_file = root / f".env.smtp.{name}"
            key_file.write_text(f"SMTP_OUTBOX_KEY={index:064x}\n")
            key_file.chmod(0o600)
        return root

    def wedding_rollback_checkout(self):
        root = self.release_checkout("wedding")
        previous = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
        subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=test@example.test",
                        "commit", "--allow-empty", "-qm", "Next release"], cwd=root, check=True)
        return root, previous

    def test_explicit_product_and_compose_identity(self):
        self.assertNotEqual(self.run_make("restart", "").returncode, 0)
        self.assertNotEqual(self.run_make("restart", "wedding", COMPOSE_PROJECT_NAME="cash").returncode, 0)
        self.assertNotEqual(self.run_make("config", "landing", COMPOSE_FILE="another.yml").returncode, 0)
        self.assertNotEqual(self.run_make("config", "landing", COMPOSE_PROJECT_NAME="mumix").returncode, 0)
        self.assertEqual(self.calls(), [])

    def test_shared_scanner_preflight_rejects_wrong_network_before_rollout(self):
        self.config["bad_scanner_network"] = True
        self.scenario.write_text(json.dumps(self.config))
        for product in ("cash", "booking", "order", "wedding"):
            result = self.run_make("deploy", product)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Shared scanner belum siap", result.stderr)
        self.assertFalse(any(set(("up", "run", "stop", "start", "build")) & set(args)
                             for _, args in self.calls()))

    def test_landing_public_verify_rejects_redirect_without_following(self):
        self.config["public_status"] = "308"
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("verify", "landing", VERIFY_PUBLIC="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("HTTP 308", result.stderr)
        self.assertEqual(self.calls()[-1][1][-1], "https://www.mumix.biz.id/healthz")
        self.assertNotIn("--location", self.calls()[-1][1])

    def test_wedding_verify_rejects_unhealthy_worker(self):
        self.config["unhealthy"] = "wedding-worker"
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("verify", "wedding")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("wedding-worker", result.stderr)
        self.assertTrue(all(project == "wedding" and command[0] in ("compose", "inspect")
                            for project, command in self.calls()))

    def test_cash_only_change_never_updates_wedding(self):
        root = self.fixture / "repo"
        (root / "apps/wedding").mkdir(parents=True)
        (root / "apps/cash").mkdir()
        shutil.copy(ROOT / "Makefile", root)
        shutil.copytree(ROOT / "infra/deploy", root / "infra/deploy")
        (root / "apps/wedding/file").write_text("wedding\n")
        cash = root / "apps/cash/file"
        cash.write_text("cash v1\n")
        scanner = root / "infra/scanner"
        scanner.mkdir()
        (scanner / "manage.sh").write_text("exit 1\n")
        (root / "packages").mkdir()
        shared = root / "packages/shared.txt"
        shared.write_text("baseline shared contract\n")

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
        # A dirty shared input must fail before Docker or revision skip.
        shared.write_text("new shared contract\n")
        result = self.run_make("update", "wedding", root, DEPLOYED_REVISION=baseline)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checkout rilis produk yang bersih", result.stderr)
        self.assertEqual(self.calls(), [])
        # Only the shared package changes; the scanner fixture was already committed.
        git("add", "packages/shared.txt")
        git("commit", "-qm", "shared change")
        result = self.run_make("update", "wedding", root, DEPLOYED_REVISION=baseline)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("Tidak ada operasi Docker", result.stdout)
        self.assertIn("Shared scanner belum siap", result.stderr)
        self.assertEqual(self.calls(), [])

    def test_landing_rollback_retains_active_image_and_touches_only_frontend(self):
        target = "landing-frontend:rollback-" + AFTER.removeprefix("sha256:")
        result = self.run_make("rollback", "landing", ROLLBACK_IMAGE=target)
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.calls()
        self.assertTrue(all(project == "landing" for project, _ in calls))
        self.assertIn(["landing", ["image", "tag", BEFORE, "landing-frontend:rollback-" + "1" * 64]], calls)
        self.assertIn(["landing", ["compose", "up", "-d", "--wait", "--no-build", "--pull", "never", "frontend"]], calls)

    def test_landing_rollback_rejects_mismatched_image_id(self):
        target = "landing-frontend:rollback-" + "3" * 64
        self.assertNotEqual(self.run_make("rollback", "landing", ROLLBACK_IMAGE=target).returncode, 0)
        self.assertFalse(any(args[:2] in (["compose", "up"], ["image", "tag"]) for _, args in self.calls()))

    def test_wedding_restart_excludes_data_services(self):
        result = self.run_make("restart", "wedding")
        self.assertEqual(result.returncode, 0, result.stderr)
        restarted = [args for _, args in self.calls() if args[:2] == ["compose", "restart"]]
        self.assertEqual(restarted, [["compose", "restart", "--no-deps", "worker", "frontend"]])

    def test_wedding_verify_rejects_runtime_database_boundary_drift(self):
        self.config["bad_wedding_boundary"] = "order"
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("verify", "wedding")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Runtime role/grant boundary failed: order", result.stderr)
        probes = [args for _, args in self.calls() if any(x.startswith("allowed=") for x in args)]
        self.assertEqual([next(x for x in args if x.startswith("DB_NAME=")) for args in probes],
                         ["DB_NAME=auth", "DB_NAME=order"])

    def test_wedding_rollback_checks_history_before_app_recreate(self):
        root, previous = self.wedding_rollback_checkout()
        result = self.run_make("rollback", "wedding", root, ROLLBACK_REVISION=previous)
        self.assertEqual(result.returncode, 0, result.stderr)
        commands = [args for _, args in self.calls()]
        first_stop = next(i for i, cmd in enumerate(commands) if cmd[:2] == ["compose", "up"])
        self.assertEqual(sum("checksum" in command[-1] for command in commands[:first_stop]), 4)
        self.assertEqual([command for command in commands if command[:2] == ["compose", "up"]], [
            ["compose", "up", "-d", "--no-deps", "--no-build", "--pull", "never", "--wait", "worker", "frontend"],
        ])

    def test_wedding_extra_migration_blocks_rollback(self):
        self.config["extra_migration"] = True
        self.scenario.write_text(json.dumps(self.config))
        root, previous = self.wedding_rollback_checkout()
        result = self.run_make("rollback", "wedding", root, ROLLBACK_REVISION=previous)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum migrasi", result.stderr)
        self.assertFalse(any(args[:2] in (["compose", "stop"], ["compose", "up"]) for _, args in self.calls()))

    def cash_state(self, current):
        state = self.fixture / "cash"
        subprocess.run(["python3", "infra/configure.py"], cwd=ROOT / "apps/cash",
                       env=self.env | {"CASH_STATE_ROOT": str(self.fixture)}, check=True, stdout=subprocess.DEVNULL)
        config = state / "stack.env"
        settings = config.read_text()
        for service in ("APP", "DB", "STORAGE"):
            settings = settings.replace(f"{service}_CPUS=\n", f"{service}_CPUS=1\n")
            settings = settings.replace(f"{service}_MEMORY=\n", f"{service}_MEMORY=256m\n")
        config.write_text(settings)
        release = state / "release.json"
        release.write_text(json.dumps({"current": current}))
        return release

    def test_cash_restart_requires_live_image_matching_release(self):
        release = self.cash_state({"revision": "a" * 40, "image": AFTER})
        wrong_image = self.run_make("restart", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(wrong_image.returncode, 0)
        self.assertFalse(any("restart" in args for _, args in self.calls()))
        current = {"revision": "a" * 40, "image": BEFORE, "schema": ["fixture-checksum"]}
        release.write_text(json.dumps({"current": current}))
        self.config["cash_history"] = ["different-checksum"]
        self.scenario.write_text(json.dumps(self.config))
        drift = self.run_make("restart", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(drift.returncode, 0)
        self.assertIn("schema berbeda", drift.stderr)
        self.assertFalse(any("restart" in args for _, args in self.calls()))
        self.config["cash_history"] = current["schema"]
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("restart", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(all(project == "cash" for project, _ in self.calls()))
        self.assertEqual([args[-3:] for _, args in self.calls() if "restart" in args],
                         [["restart", "--no-deps", "frontend"]])

    def test_cash_verify_requires_storage_and_frontend_readiness(self):
        self.cash_state({"revision": "a" * 40, "image": BEFORE})
        self.config["running"] = ["postgres"]
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("verify", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("minio", result.stderr)
        self.config["running"].append("minio")
        self.config["readiness_exit"] = 1
        self.scenario.write_text(json.dumps(self.config))
        self.assertNotEqual(self.run_make("verify", "cash", CASH_STATE_ROOT=str(self.fixture)).returncode, 0)
        self.config["readiness_exit"] = 0
        self.scenario.write_text(json.dumps(self.config))
        self.assertEqual(self.run_make("verify", "cash", CASH_STATE_ROOT=str(self.fixture)).returncode, 0)

    def test_cash_schema_preserving_update_rejects_drift_then_only_updates_frontend(self):
        root = self.release_checkout("cash")
        manifest = (ROOT / "apps/cash/infra/migrations.sha256").read_text().splitlines()
        self.cash_state({"revision": "a" * 40, "image": BEFORE, "schema": manifest})
        self.config["cash_history"] = manifest[:-1]
        self.scenario.write_text(json.dumps(self.config))
        options = {"CASH_STATE_ROOT": str(self.fixture), "REQUIRE_SCHEMA_MATCH": "1"}
        result = self.run_make("update", "cash", root, **options)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Histori database Cash berbeda", result.stderr)
        self.assertFalse(any(set(("up", "run", "stop", "start")) & set(args) for _, args in self.calls()))
        self.config["cash_history"] = manifest
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("update", "cash", root, **options)
        self.assertEqual(result.returncode, 0, result.stderr)
        writes = [args for _, args in self.calls() if set(("up", "run", "stop", "start")) & set(args)]
        self.assertEqual([args[-2:] for args in writes], [["180", "frontend"]])
        self.assertIn("--no-deps", writes[0])

    def test_wedding_schema_preserving_update_rejects_drift_and_keeps_state_services(self):
        root = self.release_checkout("wedding")
        wedding = root / "apps/wedding"
        env_file = wedding / ".env"
        env_file.write_text("\n".join(
            f"{line.split('=', 1)[0]}=fixture-only-secret-{index:032d}"
            if "_PASSWORD=" in line or "_TOKEN=" in line else line
            for index, line in enumerate((wedding / ".env.example").read_text().splitlines())
        ) + "\n")
        original_env = env_file.read_bytes()
        self.config["extra_migration"] = True
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("update", "wedding", root, REQUIRE_SCHEMA_MATCH="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum migrasi", result.stderr)
        self.assertFalse(any(set(("up", "run", "stop", "start", "build")) & set(args) for _, args in self.calls()))
        self.config["extra_migration"] = False
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("update", "wedding", root, REQUIRE_SCHEMA_MATCH="1")
        self.assertEqual(result.returncode, 0, result.stderr)
        commands = [args for _, args in self.calls()]
        starts = [args for args in commands if args[:2] == ["compose", "up"]]
        self.assertEqual([args[-2:] for args in starts], [["worker", "frontend"]])
        self.assertTrue(all("--no-deps" in args for args in starts))
        self.assertEqual([args for args in commands if args[:2] == ["compose", "stop"]],
                         [])
        self.assertFalse(any(args[0] in ("run", "build") or
                             (args[0] == "compose" and "build" in args) for args in commands))
        # Existing schema skips migration containers; only MinIO provisioning may run.
        self.assertEqual([args for args in commands if args[0] == "compose" and "run" in args], [
            ["compose", "--profile", "provision", "run", "--rm", "--no-deps",
             "--pull", "never", "--name", "wedding-storage-init", "-T", "storage-init"],
        ])
        for image in ("frontend", "worker", "postgres", "redis", "minio"):
            self.assertIn(["image", "inspect", f"fixture/{image}"], commands)
        self.assertEqual(env_file.read_bytes(), original_env)


    def test_wedding_backup_failure_starts_only_original_running_writers(self):
        root = self.release_checkout("wedding")
        wedding = root / "apps/wedding"
        env_file = wedding / ".env"
        env_file.write_text("\n".join(
            f"{line.split('=', 1)[0]}=fixture-only-secret-{index:032d}"
            if "_PASSWORD=" in line or "_TOKEN=" in line else line
            for index, line in enumerate((wedding / ".env.example").read_text().splitlines())
        ) + "\n")
        env_file.chmod(0o600)
        self.config.update(extra_migration=True, wedding_backup_failure=True)
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("update", "wedding", root)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("pg_dump gagal", result.stderr)
        self.assertIn("Container Wedding lama kembali sehat", result.stderr)
        commands = [args for _, args in self.calls()]
        self.assertEqual([args for args in commands if args[0] == "start"],
                         [["start", "b" * 64, "a" * 64]])
        self.assertFalse(any(args[0] == "run" for args in commands))
        stop = commands.index(["compose", "stop", "frontend", "worker"])
        self.assertTrue(any("pg_dump" in cmd and "--version" in cmd for cmd in commands[:stop]))

    def test_smtp_preflight_precedes_application_rollout(self):
        root = self.release_checkout("wedding")
        (root / ".env.smtp.wedding").chmod(0o644)
        result = self.run_make("update", "wedding", root)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("make smtp-config", result.stderr)
        self.assertFalse(any(set(("up", "run", "stop", "start", "build")) & set(args)
                             for _, args in self.calls()))

    def test_wedding_config_initializes_secrets_without_rollout(self):
        root = self.release_checkout("wedding")
        self.config["volumes"] = []
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("config", "wedding", root)
        self.assertEqual(result.returncode, 0, result.stderr)
        env = root / "apps/wedding/.env"
        original = env.read_bytes()
        self.assertRegex(original, rb"AUTH_DB_PASSWORD=[a-f0-9]{64}")
        self.assertEqual(env.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.run_make("config", "wedding", root).returncode, 0)
        self.assertEqual(env.read_bytes(), original)
        self.assertFalse(any(set(("up", "run", "stop", "start", "build")) & set(args)
                             for _, args in self.calls()))

    def test_cash_config_initializes_once_and_requires_operator_budget(self):
        options = {"CASH_STATE_ROOT": str(self.fixture)}
        result = self.run_make("config", "cash", **options)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("anggaran CPU", result.stderr)
        config = self.fixture / "cash/stack.env"
        original = config.read_bytes()
        self.assertEqual(config.stat().st_mode & 0o777, 0o600)
        self.assertNotEqual(self.run_make("config", "cash", **options).returncode, 0)
        self.assertEqual(config.read_bytes(), original)
        settings = original.decode()
        for service in ("APP", "DB", "STORAGE"):
            settings = settings.replace(f"{service}_CPUS=\n", f"{service}_CPUS=1\n")
            settings = settings.replace(f"{service}_MEMORY=\n", f"{service}_MEMORY=256m\n")
        config.write_text(settings)
        self.assertEqual(self.run_make("config", "cash", **options).returncode, 0)
        self.assertFalse(any(set(("up", "run", "stop", "start", "build")) & set(args)
                             for _, args in self.calls()))

    def test_cash_config_refuses_missing_credentials_with_existing_volume(self):
        self.config["volumes"] = ["cash_postgres"]
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("config", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Resource Cash existing", result.stderr)
        self.assertFalse((self.fixture / "cash/stack.env").exists())

    def test_cash_update_stops_on_build_failure_before_rollout(self):
        root = self.release_checkout("cash")
        manifest = (ROOT / "apps/cash/infra/migrations.sha256").read_text().splitlines()
        self.cash_state({"revision": "a" * 40, "image": BEFORE, "schema": manifest})
        self.config.update(missing_image=True, build_exit=7)
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("update", "cash", root, CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue(any(args[0] == "build" for _, args in self.calls()))
        self.assertFalse(any(set(("up", "run", "stop", "start")) & set(args) for _, args in self.calls()))

    def test_landing_restart_checks_final_health(self):
        self.config["unhealthy"] = "landing-frontend"
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("restart", "landing")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Layanan belum sehat", result.stderr)


if __name__ == "__main__":
    unittest.main()
