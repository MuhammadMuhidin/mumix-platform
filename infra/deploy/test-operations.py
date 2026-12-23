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
    print("\n".join(config.get("volumes", [])))
elif args[:2] == ["ps", "-aq"]:
    pass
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
        print("\n".join(config.get("running", ["postgres", "minio"])))
    elif "ps" in args and ("-aq" in args or "--quiet" in args):
        print(project + "-" + args[-1])
    elif "wget" in args and "http://127.0.0.1:8080/" in args:
        print('<header class="mumix-unified-header"><nav class="mumix-product-nav"></nav></header>')
    elif "api/health/ready" in " ".join(args):
        sys.exit(config.get("readiness_exit", 0))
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
elif args[0] == "inspect":
    if args[-2].startswith("{{.State.Status}} "):
        print("running healthy")
    elif args[-2] == "{{.Name}}":
        print("/" + args[-1])
    elif args[-2] == "{{.Image}}":
        print(config["active_image"])
    elif "org.opencontainers.image.revision" in args[-2]:
        print(config.get("landing_revision", ""))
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
        self.config = dict(active_image=BEFORE, target_image=AFTER,
                           compose={"name": "landing", "services": {"frontend": {"image": "fixture/frontend"}}})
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
        (root / "infra/runner").mkdir()
        shutil.copy(ROOT / "infra/runner/ci-environment.sh", root / "infra/runner/ci-environment.sh")
        subprocess.run(["git", "init", "-q"], cwd=root, check=True)
        subprocess.run(["git", "add", "."], cwd=root, check=True)
        subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=test@example.test",
                        "commit", "-qm", "Product fixture"], cwd=root, check=True)
        (root / ".git/info/exclude").write_text("/.env.smtp\n/.env.smtp.*\n")
        (root / ".env.smtp").write_text((ROOT / ".env.smtp.example").read_text().replace(
            "SMTP_PASSWORD=\n", "SMTP_PASSWORD=fixture000000000\n"))
        (root / ".env.smtp").chmod(0o600)
        for index, name in enumerate(("order", "booking", "cash", "kos", "laundry", "absen"), start=1):
            key_file = root / f".env.smtp.{name}"
            key_file.write_text(f"SMTP_OUTBOX_KEY={index:064x}\n")
            key_file.chmod(0o600)
        return root

    def test_explicit_product_and_compose_identity(self):
        self.assertNotEqual(self.run_make("restart", "").returncode, 0)
        self.assertNotEqual(self.run_make("restart", "landing", COMPOSE_PROJECT_NAME="cash").returncode, 0)
        self.assertNotEqual(self.run_make("config", "landing", COMPOSE_FILE="another.yml").returncode, 0)
        self.assertNotEqual(self.run_make("config", "landing", COMPOSE_PROJECT_NAME="mumix").returncode, 0)
        self.assertEqual(self.calls(), [])

    def test_shared_scanner_preflight_rejects_wrong_network_before_rollout(self):
        self.config["bad_scanner_network"] = True
        self.scenario.write_text(json.dumps(self.config))
        for product in ("cash", "booking", "order"):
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

    def test_cash_only_change_never_updates_order(self):
        root = self.fixture / "repo"
        (root / "apps/order").mkdir(parents=True)
        (root / "apps/cash").mkdir()
        shutil.copy(ROOT / "Makefile", root)
        shutil.copytree(ROOT / "infra/deploy", root / "infra/deploy")
        (root / "apps/order/file").write_text("order\n")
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
        result = self.run_make("update", "order", root, DEPLOYED_REVISION=baseline)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls(), [])
        # A dirty shared input must fail before Docker or revision skip.
        shared.write_text("new shared contract\n")
        result = self.run_make("update", "order", root, DEPLOYED_REVISION=baseline)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checkout rilis produk yang bersih", result.stderr)
        self.assertEqual(self.calls(), [])
        # Only the shared package changes; the scanner fixture was already committed.
        git("add", "packages/shared.txt")
        git("commit", "-qm", "shared change")
        result = self.run_make("update", "order", root, DEPLOYED_REVISION=baseline)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("Tidak ada operasi Docker", result.stdout)
        self.assertIn("Shared scanner belum siap", result.stderr)
        self.assertEqual(self.calls(), [])

    def test_landing_same_revision_deploy_does_not_rebuild(self):
        root = self.release_checkout("landing")
        revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
        self.config.update(target_image=BEFORE, landing_revision=revision)
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("deploy", "landing", root)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("build dilewati", result.stdout)
        self.assertFalse(any("build" in args for _, args in self.calls()))
        self.assertIn(["landing", ["compose", "up", "-d", "--wait", "--no-build", "--pull", "never", "frontend"]], self.calls())

    def test_landing_different_revision_uses_normal_build(self):
        root = self.release_checkout("landing")
        revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
        self.config.update(target_image=BEFORE, landing_revision="0" * 40)
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("deploy", "landing", root)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(["landing", ["compose", "build", "--build-arg", "MUMIX_REVISION=" + revision, "frontend"]], self.calls())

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
        # Match the production operator state contract regardless of runner umask.
        release.write_text(json.dumps({"current": current}))
        release.chmod(0o600)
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
        self.cash_state({"revision": "a" * 40, "image": BEFORE, "schema": ["fixture-checksum"]})
        self.config["cash_history"] = ["fixture-checksum"]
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

    def test_cash_verify_rejects_schema_drift(self):
        self.cash_state({"revision": "a" * 40, "image": BEFORE, "schema": ["fixture-checksum"]})
        self.config["cash_history"] = ["different-checksum"]
        self.scenario.write_text(json.dumps(self.config))
        result = self.run_make("verify", "cash", CASH_STATE_ROOT=str(self.fixture))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Histori migrasi berbeda", result.stderr)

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

    def test_smtp_preflight_precedes_application_rollout(self):
        root = self.release_checkout("order")
        (root / ".env.smtp.order").chmod(0o644)
        result = self.run_make("update", "order", root)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("make smtp-config", result.stderr)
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
