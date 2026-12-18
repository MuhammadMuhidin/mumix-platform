import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
import os
import json
import tempfile

spec=importlib.util.spec_from_file_location("ops",Path(__file__).with_name("ops.py"))
ops=importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)

class BookingOps(unittest.TestCase):
    def test_legacy_config_extends_once_only_after_validation(self):
        keys = [k for k in ops.KEYS if k not in ops.ROLE_KEYS] + ["RUNTIME_PASSWORD"]
        old = {k: f"{i:064x}" for i,k in enumerate(keys,1)}
        old.update({k: "1" if k.endswith("CPUS") else "512m" for k in ops.BUDGETS})
        old.update(APP_ORIGIN="https://booking.mumix.biz.id", APP_PORT="3150")
        with tempfile.TemporaryDirectory() as root:
            path = Path(root)/".env"
            original = "# preserved\n" + "\n".join(k+"="+v for k,v in old.items())
            path.write_text(original)
            path.chmod(0o600)
            prior = {"schema":{"0017_tenant_business_rls.sql":"x"}}
            for bad in [{"APP_PORT":"0"},{"CONTROL_PASSWORD":"1"*64},{"EXTRA":"no"}]:
                with self.assertRaises(SystemExit):
                    ops.extend_legacy_config(path,{**old,**bad},prior,None)
                self.assertEqual(path.read_text(),original)
            with self.assertRaises(SystemExit):
                ops.extend_legacy_config(path,old,prior,{"action":"update"})
            ops.extend_legacy_config(path,old,prior,None)
            extended = path.read_text()
            self.assertTrue(extended.startswith(original+"\n"))
            self.assertEqual(ops.shared_config.read(path),old)
            self.assertEqual(len(set(old[k] for k in keys+list(ops.ROLE_KEYS))),len(keys)+3)
            ops.extend_legacy_config(path,old,prior,{"action":"update"})
            self.assertEqual(path.read_text(),extended)
            self.assertEqual(path.stat().st_mode & 0o777,0o600)

    def test_postgres_healthcheck_expands_inside_container(self):
        compose = (ops.ROOT / "docker-compose.yml").read_text()
        probe = next(line for line in compose.splitlines() if "pg_isready" in line)
        self.assertIn("$$POSTGRES_DB", probe)

    def test_internal_readiness_uses_container_and_validates_health(self):
        with patch.object(ops, "compose") as compose:
            ops.verify()
            args = compose.call_args.args
            self.assertEqual(args[:5], ("exec", "-T", "frontend", "/usr/local/bin/node", "-e"))
            for contract in ("http://127.0.0.1:3000/api/health/ready", "r.status!==200",
                             "p?.ok!==true", "redirect:'manual'", "AbortSignal.timeout(25000)"):
                self.assertIn(contract, args[5])

    def test_internal_readiness_fails_closed(self):
        with patch.object(ops, "compose", side_effect=ops.subprocess.CalledProcessError(1, ["docker"])):
            with self.assertRaisesRegex(SystemExit, "Readiness Booking internal gagal"):
                ops.verify()

    def test_public_readiness_uses_curl_and_validates_json(self):
        completed = ops.subprocess.CompletedProcess([], 0, '{"ok":true}\n200', "")
        with patch.object(ops.subprocess, "run", side_effect=[completed, ops.subprocess.CompletedProcess([],0,"200","")]) as run, patch.object(ops, "compose") as compose:
            ops.verify(True)
            args = run.call_args_list[0].args[0]
            self.assertEqual(run.call_args_list[1].args[0][-1], "https://booking.mumix.biz.id/")
            self.assertEqual(args[:4], ["curl", "--disable", "--proto", "=https"])
            self.assertEqual(args[-1], "https://booking.mumix.biz.id/api/health/ready")
            for flag in ("--insecure", "-k", "--location", "-L", "--user-agent", "-A"):
                self.assertNotIn(flag, args)
            compose.assert_not_called()

    def test_public_readiness_fails_closed(self):
        fixtures = (
            (0, '{"ok":true}\n403', "HTTP 403"),
            (0, '{"ok":true}\n302', "HTTP 302"),
            (0, '{"ok":false}\n200', "respons health tidak valid"),
            (0, '<html>challenge</html>\n200', "respons health tidak valid"),
            (0, '[]\n200', "respons health tidak valid"),
            (6, "", "resolusi DNS gagal"),
            (28, "", "timeout"),
            (60, "", "sertifikat TLS gagal"),
        )
        for code, stdout, message in fixtures:
            with self.subTest(code=code, stdout=stdout), patch.object(ops.subprocess, "run", return_value=ops.subprocess.CompletedProcess([], code, stdout, "")):
                with self.assertRaisesRegex(SystemExit, message):
                    ops.verify(True)

    def test_tmpfs_mounts_reject_split_yaml_options(self):
        def model(mounts):
            return {"services":{"frontend":{"tmpfs":mounts}}}
        ops.validate_mounts(model(["/tmp","/app/.next/cache:uid=65532,gid=65532"]))
        with self.assertRaises(SystemExit):
            ops.validate_mounts(model(["/tmp","/app/.next/cache:uid=65532","gid=65532"]))
    def test_update_build_reuses_verified_data_images(self):
        with patch.object(ops, "clean"), patch.object(ops, "validate_compose"), patch.object(ops, "compose") as compose:
            ops.build(include_engines=False)
            compose.assert_called_once_with("--profile", "provision", "build", "frontend", "migrate")

    def test_build_preflight_rejects_invalid_mount_before_build(self):
        with patch.object(ops,"clean"),patch.object(ops,"capture",return_value='{"services":{"frontend":{"tmpfs":["/tmp","gid=65532"]}}}'),patch.object(ops,"compose") as compose:
            with self.assertRaises(SystemExit): ops.build()
            compose.assert_not_called()
    def test_prefix(self):
        expected={"0001.sql":"a","0002.sql":"b"}
        for good in ({},{"0001.sql":"a"},expected):
            ops.check_prefix(good,expected)
        for bad in ({"0002.sql":"b"},{"0001.sql":"x"},{"extra.sql":"x"}):
            with self.assertRaises(SystemExit): ops.check_prefix(bad,expected)
    def test_pending_compatible(self):
        pending={"action":"deploy","schema":{"a":"b"},"revision":"a"*40}
        with patch.object(ops,"run") as run:
            ops.pending_compatible(pending,"a"*40,"deploy",{"a":"b"})
            run.assert_not_called()
            ops.pending_compatible(pending,"b"*40,"deploy",{"a":"b"})
            run.assert_called_once_with(["git","merge-base","--is-ancestor","a"*40,"b"*40])
        for action,schema in (("update",{"a":"b"}),("deploy",{})):
            with self.assertRaises(SystemExit): ops.pending_compatible(pending,"b"*40,action,schema)
    def test_existing_admin_not_reset(self):
        with patch.object(ops,"sql",return_value="1"),patch("builtins.input") as ask,patch.object(ops,"compose") as compose:
            ops.admin("a"*40)
            ask.assert_not_called()
            compose.assert_not_called()
    def test_initial_admin_stdin(self):
        with patch.dict(os.environ, {}, clear=True),patch.object(ops.sys.stdin,"isatty",return_value=True),patch.object(ops.sys.stderr,"isatty",return_value=True),patch.object(ops,"sql",return_value="0"),patch("builtins.input",return_value="fixture@example.invalid"),patch.object(ops.getpass,"getpass",return_value="synthetic-fixture"),patch.object(ops,"compose") as compose:
            ops.admin("a"*40)
            self.assertEqual(compose.call_args.kwargs["input"],"synthetic-fixture\n")
            self.assertNotIn("synthetic-fixture",compose.call_args.args)
    def test_failed_readiness_stops_frontend(self):
        record={"revision":"a"*40}
        with patch.object(ops,"compose") as compose,patch.object(ops,"verify_release",side_effect=SystemExit("bad")):
            with self.assertRaises(SystemExit): ops.start(record)
            compose.assert_called_with("stop","frontend",rev=record["revision"])
    def test_rollout_checks_schema_before_admin(self):
        with patch.object(ops,"revision","a"*40,create=True),patch.object(ops,"clean"),patch.object(ops,"schema",return_value={"a":"b"}),patch.object(ops,"build"),patch.object(ops,"checked_image",return_value="image"),patch.object(ops,"run"),patch.object(ops,"output",return_value="booking_postgres_data\nbooking_minio_data"),patch.object(ops,"write") as write,patch.object(ops,"compose"),patch.object(ops,"applied_schema",side_effect=[{},{}]),patch.object(ops,"admin") as admin,patch.object(ops,"start") as start:
            with self.assertRaises(SystemExit): ops.rollout("deploy",None,None,Mock(),Mock())
            self.assertEqual(write.call_count,1)
            admin.assert_not_called()
            start.assert_not_called()

    def test_successful_initial_deploy_without_approval_or_proof(self):
        expected={"a":"b"}
        record_path,pending_path=Mock(),Mock()
        with patch.dict(os.environ,{},clear=True),patch.object(ops,"revision","a"*40,create=True),patch.object(ops,"clean"),patch.object(ops,"schema",return_value=expected),patch.object(ops,"build"),patch.object(ops,"checked_image",return_value="image"),patch.object(ops,"run"),patch.object(ops,"output",return_value="booking_postgres_data\nbooking_minio_data"),patch.object(ops,"write") as write,patch.object(ops,"compose"),patch.object(ops,"applied_schema",side_effect=[{},expected]),patch.object(ops,"admin") as admin,patch.object(ops,"start") as start:
            ops.rollout("deploy",None,None,record_path,pending_path)
            admin.assert_called_once_with("a"*40)
            start.assert_called_once_with({"revision":"a"*40,"schema":expected,"image":"image"})
            self.assertEqual(write.call_count,2)
            pending_path.unlink.assert_called_once()
    def test_routine_update_without_approval_or_proof(self):
        expected={"a":"b"}
        prior={"revision":"a"*40,"schema":expected,"image":"old"}
        with patch.dict(os.environ,{},clear=True),patch.object(ops,"revision","b"*40,create=True),patch.object(ops,"clean"),patch.object(ops,"schema",return_value=expected),patch.object(ops,"verify_existing_engines"),patch.object(ops,"verify_release") as verified,patch.object(ops,"build"),patch.object(ops,"checked_image",return_value="new"),patch.object(ops,"run"),patch.object(ops,"output",return_value="booking_postgres_data\nbooking_minio_data"),patch.object(ops,"write") as write,patch.object(ops,"compose") as compose,patch.object(ops,"applied_schema",return_value=expected),patch.object(ops,"admin"),patch.object(ops,"start"):
            ops.rollout("update",prior,None,Mock(),Mock())
            verified.assert_called_once_with(prior)
            self.assertEqual(write.call_args.args[1]["previous"],prior)
            self.assertIn(("stop","frontend"),[c.args for c in compose.call_args_list])
    def test_existing_engine_change_blocks_before_build(self):
        expected={"a":"b"}
        prior={"revision":"a"*40,"schema":expected,"image":"old"}
        with patch.object(ops,"revision","b"*40,create=True),patch.object(ops,"clean"),patch.object(ops,"schema",return_value=expected),patch.object(ops,"verify_release"),patch.object(ops,"output",return_value="booking_postgres_data\nbooking_minio_data"),patch.object(ops,"verify_existing_engines",side_effect=SystemExit("engine changed")),patch.object(ops,"build") as build:
            with self.assertRaises(SystemExit): ops.rollout("update",prior,None,Mock(),Mock())
            build.assert_not_called()

    def test_old_volume_blocks_new_deployment(self):
        with patch.object(ops,"revision","a"*40,create=True),patch.object(ops,"clean"),patch.object(ops,"schema",return_value={"a":"b"}),patch.object(ops,"output",return_value="booking_database"),patch.object(ops,"build") as build:
            with self.assertRaisesRegex(SystemExit,"Volume Booking lama"):
                ops.rollout("deploy",None,None,Mock(),Mock())
            build.assert_not_called()

    def test_changed_schema_requires_verified_backup_before_migration(self):
        old = {"a": "b"}
        expected = {"a": "b", "c": "d"}
        prior = {"revision": "a" * 40, "schema": old, "image": "old"}
        for failure in (True, False):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as directory:
                pending_path = Path(directory) / "pending.json"
                record_path = Path(directory) / "release.json"
                result = SystemExit("backup failed") if failure else "a" * 32
                with patch.object(ops, "revision", "b" * 40, create=True), \
                     patch.object(ops, "clean"), patch.object(ops, "schema", return_value=expected), \
                     patch.object(ops, "verify_existing_engines"), patch.object(ops, "verify_release"), \
                     patch.object(ops, "build"), patch.object(ops, "checked_image", return_value="new"), \
                     patch.object(ops, "run"), patch.object(ops, "compose") as compose, \
                     patch.object(ops, "output", return_value="booking_postgres_data\nbooking_minio_data"), \
                     patch.object(ops, "applied_schema", side_effect=[old, old, old, expected]), \
                     patch.object(ops, "admin"), patch.object(ops, "start"), \
                     patch.object(ops, "resume_active_frontend") as recover, \
                     patch.object(ops.migration_rollout, "database_backup", side_effect=[None, result]) as backup:
                    if failure:
                        with self.assertRaisesRegex(SystemExit, "backup failed"):
                            ops.rollout("update", prior, None, record_path, pending_path)
                        recover.assert_called_once_with(prior, json.loads(pending_path.read_text()), pending_path)
                    else:
                        def assert_backup_record(*args, **kwargs):
                            if "migrate" in args:
                                self.assertEqual(json.loads(pending_path.read_text())["migration_backup"], "a" * 32)
                        compose.side_effect = assert_backup_record
                        ops.rollout("update", prior, None, record_path, pending_path)
                        self.assertFalse(pending_path.exists())
                        recover.assert_not_called()
                    self.assertEqual(any("migrate" in c.args for c in compose.call_args_list), not failure)
                    self.assertEqual(backup.call_args_list[0].kwargs, {"preflight": True})
                    backup.assert_called_with("booking", old, expected, None)


if __name__=="__main__": unittest.main()
