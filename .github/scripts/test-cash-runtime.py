"""Exercise the actual Cash CI scripts with isolated fake Docker, Git and HTTP."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ("build.sh", "build-dependencies.sh", "verify-runtime.sh")

FAKES = {
    "git": """#!/bin/sh
case "$1" in rev-parse) echo synthetic-revision;; diff|ls-files) :;; *) exit 1;; esac
""",
    "docker": """#!/bin/sh
printf '%s\\n' "$*" >> "$CALLS"
case "$*" in
  *'cat infra/migrations.sha256'*) cat infra/migrations.sha256;;
  *'migrate status'*) [ "$MODE" != migration_fail ];;
  *'up -d --no-deps'*) [ "$MODE" != start_fail ];;
  *'ps -q frontend'*) echo fakecid;;
  *'ReadonlyRootfs'*) if [ "$MODE" = writable ]; then echo 'false 65532:65532'; else echo 'true 65532:65532'; fi;;
  *'inspect --format {{.Image}}'*) if [ "$MODE" = wrong_image ]; then echo wrong; else echo sha256:fixture; fi;;
  *'image inspect --format'*) echo sha256:fixture;;
  'image inspect '*) exit 1;;
  'build '*) case "$MODE:$*" in build_fail:*postgres.Dockerfile*|build_fail:*'--target operator'*) exit 1;; esac;;
esac
""",
    "curl": """#!/bin/sh
printf '%s\\n' "$*" >> "$CALLS"
case "$MODE:$*" in ready_fail:*'/api/health/ready'*) exit 1;; esac
case "$*" in
  *'http://127.0.0.1:3000/login') printf '%s' '<h1>Masuk</h1><input type="password">';;
  *'http://127.0.0.1:3000/')
    if [ "$MODE" = render_fail ]; then
      printf '%s' '<template data-dgst="2306718741"></template>'
    else
      printf '%s' '<footer class="mumix-ecosystem-footer"><a href="https://wa.me/6288808309366" target="_blank" rel="noopener noreferrer">WhatsApp</a><a href="mailto:cs.mumix@gmail.com">Email</a><a href="https://www.mumix.biz.id/">© 2022–<span data-mumix-copyright-year>2026</span> MUMIX</a></footer>'
    fi;;
esac
""",
}


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory()
        self.addCleanup(fixture.cleanup)
        workspace = Path(fixture.name)
        self.root = workspace / "apps/cash"
        self.root.mkdir(parents=True)
        scanner = workspace / "infra/scanner"
        scanner.mkdir(parents=True)
        for filename in ("manage.sh", "docker-compose.yml"):
            shutil.copyfile(ROOT / "infra/scanner" / filename, scanner / filename)
        runner = workspace / "infra/runner"
        runner.mkdir(parents=True)
        shutil.copyfile(ROOT / "infra/runner/ci-environment.sh", runner / "ci-environment.sh")
        http = workspace / "infra/http"
        http.mkdir(parents=True)
        shutil.copyfile(ROOT / "infra/http/assert-page.py", http / "assert-page.py")
        for name in ("infra", ".local", "bin"):
            (self.root / name).mkdir()
        for name in SCRIPTS:
            shutil.copyfile(ROOT / "apps/cash/infra" / name, self.root / "infra" / name)
            subprocess.run(["bash", "-n", str(self.root / "infra" / name)], check=True)
        for name, source in FAKES.items():
            path = self.root / "bin" / name
            path.write_text(source)
            path.chmod(0o700)
        (self.root / "infra/migrations.sha256").write_text("synthetic manifest\n")
        (self.root / ".local/stack.env").touch(mode=0o600)
        self.calls = self.root / "calls"
        self.env = dict(os.environ, PATH=str(self.root / "bin") + ":" + os.environ["PATH"],
                        CALLS=str(self.calls))
        self.env.pop("BUILD_CA", None)

    def run_script(self, *args, mode="ok", hosted=True):
        self.calls.write_text("")
        env = dict(self.env, MODE=mode,
                   GITHUB_ACTIONS="true" if hosted else "false",
                   RUNNER_ENVIRONMENT="self-hosted" if hosted else "local",
                   GITHUB_EVENT_NAME="workflow_dispatch" if hosted else "",
                   MUMIX_UBUNTU_CI="1" if hosted else "")
        result = subprocess.run(["bash", *args], cwd=self.root, env=env, capture_output=True, text=True)
        return result, self.calls.read_text()

    def test_runtime_success_and_negative_paths(self):
        for mode in ("ok", "migration_fail", "start_fail", "wrong_image", "writable", "ready_fail", "render_fail"):
            with self.subTest(mode=mode):
                result, calls = self.run_script("infra/verify-runtime.sh", mode=mode)
                self.assertEqual(result.returncode == 0, mode == "ok", result.stderr)
                if mode == "ok":
                    self.assertIn("stop frontend", calls)
                elif mode == "migration_fail":
                    self.assertNotIn("up -d", calls)
                elif mode == "start_fail":
                    self.assertIn("logs --no-color", calls)

    def test_cleanup_is_hosted_and_project_scoped(self):
        result, calls = self.run_script("infra/verify-runtime.sh", "cleanup")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("-p cash-dev", calls)
        self.assertIn("down --volumes", calls)
        result, calls = self.run_script("infra/verify-runtime.sh", "cleanup", hosted=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(calls, "")

    def test_build_collects_failures_on_ci(self):
        result, calls = self.run_script("infra/build.sh", mode="build_fail")
        self.assertNotEqual(result.returncode, 0)
        for marker in ("postgres.Dockerfile", "minio.Dockerfile", "build scanner",
                       "--target operator", "--target runtime"):
            self.assertIn(marker, calls)
        result, calls = self.run_script("infra/build.sh", mode="build_fail", hosted=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("postgres.Dockerfile", calls)
        self.assertNotIn("minio.Dockerfile", calls)
        self.assertNotIn("--target operator", calls)


if __name__ == "__main__":
    unittest.main()
