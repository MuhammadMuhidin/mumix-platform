"""Contract tests for the production operator, using temporary files and mocked Docker."""
import hashlib
import json
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ORIGINAL_CWD = Path.cwd()
SPEC = importlib.util.spec_from_file_location("order_ops", Path(__file__).with_name("ops.py"))
ops = importlib.util.module_from_spec(SPEC)
try:
    SPEC.loader.exec_module(ops)
finally:
    os.chdir(ORIGINAL_CWD)


class ConfigContract(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "order"
        self.path.mkdir(mode=0o700)
        self.env = self.path / ".env"
        paths = patch.multiple(ops, STATE=self.path, ENV=self.env,
                               RELEASE=self.path / "release.json", PENDING=self.path / "pending.json")
        paths.start()
        self.addCleanup(paths.stop)

    def test_update_uses_digest_of_existing_volume_engine(self):
        repo = "cgr.dev/chainguard/postgres@sha256:" + "1" * 64
        mount = '[{"Type":"volume","Name":"order_postgres_data","Destination":"/var/lib/postgresql/data"}]'
        responses = ["a" * 12, mount, "sha256:" + "2" * 64, repo, '["' + repo + '"]']
        with patch.dict(os.environ), patch.object(ops, "run", side_effect=responses):
            ops.preserve_data_images({"order_postgres_data"})
            self.assertEqual(os.environ["ORDER_POSTGRES_IMAGE"], repo)
        for replies in ([""], ["a" * 12, "[]"], responses[:3] + [repo, "[]"],
                        responses[:3] + ["unknown-registry.example/engine:5", "[]"]):
            with self.subTest(replies=replies), patch.object(ops, "run", side_effect=replies), self.assertRaises(SystemExit):
                ops.preserve_data_images({"order_postgres_data"})

    def test_update_preserves_hardened_local_engine_and_rejects_tag_drift(self):
        mount = '[{"Type":"volume","Name":"order_postgres_data","Destination":"/var/lib/postgresql/data"}]'
        tagged = "order-postgres:17.12-alpine-20261217"
        image_id = "sha256:" + "2" * 64
        responses = ["a" * 12, mount, image_id, tagged, image_id]
        with patch.dict(os.environ), patch.object(ops, "run", side_effect=responses) as docker:
            ops.preserve_data_images({"order_postgres_data"})
            docker.assert_called_with("docker", "image", "inspect", "--format", "{{.Id}}", tagged, capture=True)
            self.assertEqual(os.environ["ORDER_POSTGRES_IMAGE"], tagged)
        for replies in (["a" * 12, mount, image_id, tagged, "sha256:" + "3" * 64],
                        ["a" * 12, mount, image_id, "order-postgres:latest", "[]"],
                        ["a" * 12, mount, image_id, "order-minio:chainguard-20261217", "[]"]):
            with self.subTest(replies=replies), patch.object(ops, "run", side_effect=replies), self.assertRaises(SystemExit):
                ops.preserve_data_images({"order_postgres_data"})

    def test_update_preserves_minio_digest_reported_by_docker(self):
        digest = "3614fc2e165a6ac257b6481a0ce244522e3caeff331dae97ce80620cf1720486"
        mount = json.dumps([{"Type": "volume", "Name": "order_minio_data", "Destination": "/data"}])
        image_id = "sha256:" + "2" * 64
        for prefix in ("", "docker.io/", "cgr.dev/"):
            repo = prefix + "chainguard/minio@sha256:" + digest
            replies = ["a" * 12, mount, image_id, repo, json.dumps([repo])]
            with self.subTest(repo=repo), patch.dict(os.environ), patch.object(ops, "run", side_effect=replies) as docker:
                ops.preserve_data_images({"order_minio_data"})
                docker.assert_called_with("docker", "image", "inspect", "--format", "{{json .RepoDigests}}", image_id, capture=True)
                self.assertEqual(os.environ["ORDER_MINIO_IMAGE"], repo)
        for repo in ("registry.example/chainguard/minio@sha256:" + digest,
                     "chainguard/postgres@sha256:" + digest, "chainguard/minio:latest"):
            replies = ["a" * 12, mount, image_id, repo, json.dumps([repo])]
            with self.subTest(repo=repo), patch.object(ops, "run", side_effect=replies), self.assertRaises(SystemExit):
                ops.preserve_data_images({"order_minio_data"})

    def test_new_state_parent_is_private_with_group_writable_umask(self):
        parent = self.path / ".state"
        state = parent / "order"
        old_umask = os.umask(0o002)
        self.addCleanup(os.umask, old_umask)
        with patch.dict(os.environ, {}, clear=True), patch.multiple(ops, STATE=state), \
             patch.object(ops, "config", side_effect=SystemExit):
            with self.assertRaises(SystemExit):
                ops.main("config")
        self.assertEqual(parent.stat().st_mode & 0o777, 0o700)
        self.assertEqual(state.stat().st_mode & 0o777, 0o700)

    def test_missing_config_is_not_recreated_if_durable_state_exists(self):
        for filename in ("release.json", "pending.json"):
            with self.subTest(filename=filename):
                marker = self.path / filename
                marker.write_text("{}")
                with patch.object(ops, "run") as docker, self.assertRaises(SystemExit):
                    ops.config(create=True)
                docker.assert_not_called()
                self.assertFalse(self.env.exists())
                marker.unlink()
        for replies in (["volume"], ["", "container"]):
            with self.subTest(replies=replies), patch.object(ops, "run", side_effect=replies):
                with self.assertRaises(SystemExit):
                    ops.config(create=True)
                self.assertFalse(self.env.exists())

    def test_initial_credentials_are_private_distinct_and_not_rotated(self):
        with patch.object(ops, "run", return_value=""):
            # Initial creation requires the operator to supply resource limits and WhatsApp.
            with self.assertRaises(SystemExit):
                ops.config(create=True)
            original = self.env.read_bytes()
            self.assertEqual(self.env.stat().st_mode & 0o777, 0o600)
            entries = dict(line.split("=", 1) for line in original.decode().splitlines())
            secrets = [entries[key] for key in ops.SECRET_KEYS]
            self.assertEqual(len(secrets), len(set(secrets)))
            for value in secrets:
                self.assertRegex(value, r"^[0-9a-f]{64}$")
            with self.assertRaises(SystemExit):
                ops.config(create=True)
            self.assertEqual(self.env.read_bytes(), original)
            entries["WHATSAPP_NUMBER"] = "6281234567890"
            for alias in ops.RESOURCE_ALIASES:
                entries[alias] = "0.5" if alias.endswith("CPUS") else "256m"
            self.env.write_text("".join(f"{k}={v}\n" for k, v in entries.items()))
            values = ops.config()
            self.assertEqual(set(values), ops.KEYS)
            for key, value in zip(ops.SECRET_KEYS, secrets):
                self.assertEqual(values[key], value)

    def test_insecure_config_and_symlink_are_rejected(self):
        self.env.write_text("fixture")
        self.env.chmod(0o644)
        with self.assertRaises(SystemExit):
            ops.config()
        self.env.unlink()
        target = self.path / "target"
        target.write_text("fixture")
        target.chmod(0o600)
        self.env.symlink_to(target)
        with self.assertRaises(SystemExit):
            ops.config(create=True)


class ResumeContract(unittest.TestCase):
    old = "a" * 40
    new = "b" * 40

    def setUp(self):
        self.pending = {"revision": self.old, "action": "deploy"}

    def test_only_stopped_initial_deploy_with_matching_schema_can_resume(self):
        with patch.object(ops, "run") as git, \
             patch.object(ops, "compose", return_value="") as compose, \
             patch.object(ops, "database_schema", return_value=["migration"]), \
             patch.object(ops, "expected_schema", return_value=["migration"]):
            ops.validate_initial_resume("deploy", self.new, None, self.pending)
            git.assert_called_once_with("git", "merge-base", "--is-ancestor", self.old, self.new)
            compose.assert_called_once_with(self.new, "ps", "--status", "running", "-q", "frontend", capture=True)

    def test_rejects_active_release_wrong_action_and_invalid_revision(self):
        invalid = [
            ("deploy", {"revision": self.old}, self.pending),
            ("update", None, self.pending),
            ("deploy", None, {"revision": self.old, "action": "update"}),
            ("deploy", None, {"revision": "invalid", "action": "deploy"}),
        ]
        for action, active, pending in invalid:
            with self.subTest(action=action, pending=pending), patch.object(ops, "run") as git:
                with self.assertRaises(SystemExit):
                    ops.validate_initial_resume(action, self.new, active, pending)
                git.assert_not_called()

    def test_running_frontend_and_schema_mismatch_fail_closed(self):
        for running, schema in (("container", ["migration"]), ("", ["FAILED:migration"])):
            with self.subTest(running=running, schema=schema), \
                 patch.object(ops, "run"), patch.object(ops, "compose", return_value=running), \
                 patch.object(ops, "database_schema", return_value=schema), \
                 patch.object(ops, "expected_schema", return_value=["migration"]):
                with self.assertRaises(SystemExit):
                    ops.validate_initial_resume("deploy", self.new, None, self.pending)

    def test_unrelated_git_revision_cannot_resume(self):
        with patch.object(ops, "run", side_effect=ops.subprocess.CalledProcessError(1, ["git"])), \
             patch.object(ops, "compose") as compose:
            with self.assertRaises(ops.subprocess.CalledProcessError):
                ops.validate_initial_resume("deploy", self.new, None, self.pending)
            compose.assert_not_called()


class PendingUpdateRecovery(unittest.TestCase):
    active = {"revision": "a" * 40, "schema": ["old"], "image": "sha256:" + "b" * 64}
    pending = {"revision": "c" * 40, "action": "update", "migration_backup": "d" * 32}
    cid = "e" * 64

    def test_rejects_schema_drift_and_wrong_existing_image(self):
        with patch.object(ops, "database_schema", return_value=["FAILED:new"]), \
             patch.object(ops, "compose") as compose, self.assertRaises(SystemExit):
            ops.pending_update_frontend(self.active, self.pending)
        compose.assert_not_called()
        with patch.object(ops, "database_schema", return_value=["old"]), \
             patch.object(ops, "compose", return_value=self.cid), \
             patch.object(ops, "run", return_value="wrong"), self.assertRaises(SystemExit):
            ops.pending_update_frontend(self.active, self.pending)

    def test_invalidates_backup_before_restarting_verified_container(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "pending.json"
            ops.atomic(path, json.dumps(self.pending))

            def assert_invalidation(containers):
                self.assertEqual(containers, [self.cid])
                self.assertEqual(json.loads(path.read_text()),
                                 {"revision": self.pending["revision"], "action": "update"})

            with patch.object(ops, "PENDING", path), \
                 patch.object(ops, "pending_update_frontend", return_value=self.cid), \
                 patch.object(ops.migration_rollout, "start_existing", side_effect=assert_invalidation), \
                 patch.object(ops, "verify") as verify:
                ops.resume_active_frontend(self.active, self.pending)
            verify.assert_called_once_with(self.active["revision"], self.active)

    def test_backup_failure_restores_writer_without_running_migrations(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ".state" / "order"
            pending_path = path / "pending.json"
            failure = ops.subprocess.CalledProcessError(1, ["backup"])
            with patch.dict(os.environ, {}, clear=True), \
                 patch.multiple(ops, STATE=path, PENDING=pending_path, ENV=path / ".env"), \
                 patch.object(ops, "config"), patch.object(ops, "state", return_value={"current": self.active}), \
                 patch.object(ops, "current_revision", return_value=self.pending["revision"]), \
                 patch.object(ops, "expected_schema", return_value=["old", "new"]), \
                 patch.object(ops, "database_schema", return_value=["old"]), \
                 patch.object(ops, "preserve_data_images"), patch.object(ops, "verify"), \
                 patch.object(ops, "run", side_effect=lambda *args, **kw: "order_postgres_data\norder_minio_data" if args[:3] == ("docker", "volume", "ls") else ""), \
                 patch.object(ops, "compose") as compose, \
                 patch.object(ops.migration_rollout, "database_backup", side_effect=[None, failure]) as backup, \
                 patch.object(ops, "resume_active_frontend") as recover, self.assertRaises(ops.subprocess.CalledProcessError):
                ops.main("update")
            self.assertEqual(backup.call_args_list[0].kwargs, {"preflight": True})
            self.assertEqual(compose.call_args.args, (self.active["revision"], "stop", "frontend"))
            recover.assert_called_once_with(self.active, json.loads(pending_path.read_text()))


class ReleaseContract(unittest.TestCase):
    def test_manifest_contains_every_current_migration_and_exact_checksum(self):
        migrations = sorted((ops.ROOT / "prisma/migrations").glob("*/migration.sql"))
        self.assertGreaterEqual(len(migrations), 13)
        expected = [f"{p.parent.name}:{hashlib.sha256(p.read_bytes()).hexdigest()}" for p in migrations]
        self.assertEqual(ops.expected_schema(), expected)
        for entry in expected:
            self.assertRegex(entry, r"^\d{14}_[a-z_]+:[0-9a-f]{64}$")

    def test_service_hosts_are_project_scoped(self):
        compose = (ops.ROOT / "docker-compose.yml").read_text()
        self.assertNotIn("@postgres:5432", compose)
        self.assertNotIn("http://minio:9000", compose)
        self.assertEqual(compose.count("@\u0024{COMPOSE_PROJECT_NAME:-order}-postgres:5432"), 3)
        self.assertIn("http://\u0024{COMPOSE_PROJECT_NAME:-order}-minio:9000", compose)
        self.assertIn("STORAGE_HOST: \u0024{COMPOSE_PROJECT_NAME:-order}-minio", compose)
        script = (ops.ROOT / "infra/storage-init.sh").read_text()
        self.assertEqual(script.count("http://$STORAGE_HOST:9000"), 2)

    def test_compose_never_uses_a_caller_supplied_project_name(self):
        with patch.object(ops, "run") as run, patch.dict(os.environ, {"COMPOSE_PROJECT_NAME": "foreign", "ORDER_REVISION": "foreign"}):
            ops.compose("a" * 40, "ps", capture=True)
        args, kwargs = run.call_args
        self.assertEqual(args[:4], ("docker", "compose", "--project-name", "order"))
        self.assertEqual(kwargs["env"]["COMPOSE_PROJECT_NAME"], "order")
        self.assertEqual(kwargs["env"]["ORDER_REVISION"], "a" * 40)


class ReadinessContract(unittest.TestCase):
    def test_production_verification_matches_runtime_entrypoint(self):
        revision = "a" * 40
        record = {"revision": revision, "schema": ["migration"], "image": "sha256:fixture"}
        with patch.object(ops, "compose", return_value="fixture-cid") as compose, \
             patch.object(ops, "run", side_effect=["true", "true", "true", "sha256:fixture"]), \
             patch.object(ops, "database_schema", return_value=["migration"]), \
             patch.dict(os.environ, {"VERIFY_PUBLIC": "0"}):
            ops.verify(revision, record)
            args = compose.call_args.args
            self.assertEqual(args[:6], (revision, "exec", "-T", "frontend", "/usr/bin/node", "-e"))
            self.assertIn("127.0.0.1:3000/api/health/ready", args[6])
            self.assertIn('ENTRYPOINT ["/usr/bin/node"]', (ops.ROOT / "Dockerfile").read_text().split(" AS runtime", 1)[1])

    def test_readiness_failure_is_not_ignored(self):
        revision = "a" * 40
        failure = ops.subprocess.CalledProcessError(1, ["docker", "compose", "exec"])
        def respond(*args, **kwargs):
            if args[1] == "exec":
                raise failure
            return "fixture-cid"
        with patch.object(ops, "compose", side_effect=respond), \
             patch.object(ops, "run", return_value="true"), \
             patch.dict(os.environ, {"VERIFY_PUBLIC": "0"}):
            with self.assertRaises(ops.subprocess.CalledProcessError):
                ops.verify(revision)


class AdminEntrypointTests(unittest.TestCase):
    def test_bootstrap_passes_script_directly_and_password_only_on_stdin(self):
        with patch.object(ops, "compose", return_value="0") as compose, \
             patch.dict(os.environ, {"ADMIN_USERNAME": "fixture-admin", "ADMIN_PASSWORD": "synthetic-password-123"}, clear=True):
            ops.ensure_admin("a" * 40)
            compose.assert_called_with("a" * 40, "--profile", "provision", "run", "--rm", "-T", "--no-deps",
                                       "migrate", "scripts/admin.mjs", "fixture-admin", stdin="synthetic-password-123")

    def test_existing_admin_is_not_recreated(self):
        with patch.object(ops, "compose", return_value="1") as compose:
            ops.ensure_admin("a" * 40)
            compose.assert_called_once()

    def test_reset_passes_script_directly_and_disables_pull(self):
        with patch.object(ops.sys.stdin, "isatty", return_value=True), \
             patch.object(ops.sys.stderr, "isatty", return_value=True), \
             patch("builtins.input", return_value="fixture-admin"), \
             patch.object(ops.getpass, "getpass", return_value="synthetic-password-456"), \
             patch.object(ops, "compose") as compose:
            ops.reset_admin_password("a" * 40)
            compose.assert_called_once_with("a" * 40, "--profile", "provision", "run", "--rm", "-T", "--no-deps",
                                            "--pull", "never", "migrate", "scripts/admin.mjs", "fixture-admin",
                                            "reset-password", stdin="synthetic-password-456")


class InitialRolesTests(unittest.TestCase):
    def test_fresh_role_setup_and_retry(self):
        for count in ("0", "3"):
            with self.subTest(count=count), patch.object(ops, "compose", return_value=count) as compose:
                ops.initialize_roles("a"*40)
                calls = [call.args for call in compose.call_args_list]
                self.assertEqual(any("postgres-init" in args for args in calls), count == "0")
                self.assertIn("order-postgres", calls[-1])
                self.assertIn("MIGRATOR_PASSWORD", calls[-1])
                self.assertIn("stdin", compose.call_args.kwargs)

    def test_partial_roles_fail_closed(self):
        with patch.object(ops, "compose", return_value="1") as compose:
            with self.assertRaises(SystemExit):
                ops.initialize_roles("a"*40)
            compose.assert_called_once()


if __name__ == "__main__":
    unittest.main()
