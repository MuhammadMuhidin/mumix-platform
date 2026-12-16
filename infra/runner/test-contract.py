"""Local tests: validate fail-closed Compose contract and shell syntax without Docker."""
import copy
import os
import tempfile
import importlib.util
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("validator", ROOT / "validate-compose.py")
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)

def fixture():
    specs = {
        "runner": (1, 3072, 512, "1001:1001"),
        "postgres": (0.5, 512, 128, "70:70"),
    }
    services = {}
    for name, (cpu, mib, pids, user) in specs.items():
        services[name] = {
            "container_name": "mumix-ci-" + name, "user": user, "read_only": True,
            "cap_drop": ["ALL"], "security_opt": ["no-new-privileges:true"],
            "cpus": cpu, "mem_limit": mib * 1024**2, "memswap_limit": mib * 1024**2,
            "pids_limit": pids, "restart": "no",
            "logging": {"driver": "local", "options": {"max-size": "5m", "max-file": "2"}},
        }
    services["runner"].update(
        networks={"ci": None}, image="mumix-ci-runner:local",
        sysctls={"net.ipv6.conf.all.disable_ipv6": "1", "net.ipv6.conf.default.disable_ipv6": "1"},
        tmpfs=["/home/runner:rw,exec,nosuid,nodev,size=2560m,uid=1001,gid=1001,mode=0700", "/tmp:rw,exec,nosuid,nodev,size=256m,uid=1001,gid=1001,mode=1777"],
    )
    services["postgres"].update(
        network_mode="service:runner", image="fixture@sha256:example",
        command=["postgres", "-c", "listen_addresses=127.0.0.1"],
        tmpfs=["/var/lib/postgresql/data:rw,nosuid,nodev,size=256m,uid=70,gid=70,mode=0700", "/var/run/postgresql:rw,nosuid,nodev,size=8m,uid=70,gid=70,mode=0770", "/tmp:rw,nosuid,nodev,size=16m,uid=70,gid=70,mode=1777"],
    )
    return {"name": "mumix-ci", "services": services, "networks": {"ci": {
        "name": "mumix-ci-net", "driver": "bridge", "enable_ipv6": False,
        "driver_opts": {"com.docker.network.bridge.name": "br-mumix-ci"},
    }}}

class Contract(unittest.TestCase):
    def test_accepts_expected_shape(self):
        validator.validate(fixture())

    def test_configurable_resources(self):
        from runner_config import ConfigError, read_config, resources, totals, check_host, show
        from contextlib import redirect_stdout
        from io import StringIO
        from decimal import Decimal
        fake_pat = "github_pat_" + "a" * 30
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ".env"
            path.write_text("GITHUB_PAT=" + fake_pat + "\n")
            path.chmod(0o600)
            self.assertEqual(read_config(path)["RUNNER_MEMORY"], "3072m")
            path.write_text("GITHUB_PAT=" + fake_pat + "\nRUNNER_MEMORY=4096m\nRUNNER_CPU=1.5\n")
            cfg = read_config(path)
            self.assertEqual(totals(cfg), (Decimal("2.0"), 4608))
            out = StringIO()
            with redirect_stdout(out):
                show(cfg)
            self.assertNotIn(fake_pat, out.getvalue())
            self.assertIn("4608 MiB", out.getvalue())
            sample = Path(tmp) / "meminfo"
            sample.write_text("MemAvailable: 6000000 kB\n")
            check_host(cfg, sample, cpus=4)
            with self.assertRaises(ConfigError):
                check_host(cfg, sample, cpus=2)
            sample.write_text("MemAvailable: 1000000 kB\n")
            with self.assertRaises(ConfigError):
                check_host(cfg, sample, cpus=4)
        candidate = fixture()
        candidate["services"]["runner"].update(cpus=1.5, mem_limit=4096*1024**2, memswap_limit=4096*1024**2)
        validator.validate(candidate, cfg)
        with self.assertRaises(ValueError):
            validator.validate(candidate)
        candidate["services"]["runner"]["memswap_limit"] = 8192*1024**2
        with self.assertRaises(ValueError):
            validator.validate(candidate, cfg)
        for bad in (
            {"RUNNER_CPU": "NaN"}, {"RUNNER_CPU": "0"}, {"RUNNER_CPU": "2.5", "POSTGRES_CPU": "1"},
            {"RUNNER_MEMORY": "99999m"}, {"RUNNER_MEMORY": "2048m"}, {"POSTGRES_MEMORY": "$(id)"},
            {"POSTGRES_MEMORY": "512"}, {"POSTGRES_CPU": "0.1"},
        ):
            with self.subTest(bad=bad), self.assertRaises(ConfigError):
                resources(bad)

    def test_rejects_unsafe_changes(self):
        mutations = [
            ("runner", "privileged", True), ("runner", "volumes", ["/var/run/docker.sock:/var/run/docker.sock"]),
            ("runner", "ports", ["8080:80"]), ("runner", "user", "0:0"),
            ("runner", "read_only", False), ("runner", "cap_add", ["SYS_ADMIN"]),
            ("runner", "network_mode", "host"), ("runner", "environment", {"PRODUCTION_SECRET": "fixture"}),
            ("runner", "mem_limit", 4096 * 1024**2), ("runner", "memswap_limit", 0),
            ("runner", "cpus", 2), ("runner", "pids_limit", 0),
            ("runner", "tmpfs", ["/home/runner:rw"]), ("runner", "sysctls", {}),
            ("postgres", "network_mode", "host"), ("postgres", "command", ["postgres"]),
            ("postgres", "image", "postgres:latest"), ("postgres", "ports", ["5432:5432"]),
            ("postgres", "restart", "always"),
        ]
        for service, field, value in mutations:
            with self.subTest(service=service, field=field):
                candidate = copy.deepcopy(fixture())
                candidate["services"][service][field] = value
                with self.assertRaises(ValueError):
                    validator.validate(candidate)

    def test_memory_diagnostics_and_exit_status(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name, value in {
                "memory.current": "100\n", "memory.peak": "200\n", "memory.max": "300\n",
                "memory.stat": "anon 20\nfile 40\nshmem 30\n",
                "memory.events": "oom 1\noom_kill 2\n",
            }.items():
                (root / name).write_text(value)
            script = 'source "$1"; memory_snapshot test "$2"; memory_stage_result "$3" "$4" "$5"'
            for status, before, after, expected in (
                (0, 2, 2, 0), (0, 1, 2, 137), (1, 1, 2, 1), (137, 2, 2, 137),
                (0, "", "", 0),
            ):
                with self.subTest(status=status, before=before, after=after):
                    result = subprocess.run(
                        ["bash", "-c", script, "_", str(ROOT / "memory.sh"), directory,
                         str(status), str(before), str(after)], capture_output=True, text=True)
                    self.assertEqual(result.returncode, expected, result.stderr)
                    self.assertIn("memory.current=100", result.stdout)
                    self.assertIn("shmem=30", result.stdout)
                    self.assertIn("oom_kill=2", result.stdout)
                    if before == 1:
                        self.assertIn("OOM kill detected", result.stderr)

    def test_rejects_production_network(self):
        candidate = fixture()
        candidate["networks"]["ci"]["external"] = True
        with self.assertRaises(ValueError):
            validator.validate(candidate)

    def test_firewall_scoped_hook(self):
        # Simulated iptables output, not a real host firewall or reachability test.
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            chains = {
                "FORWARD": "-P FORWARD DROP\n-A FORWARD -i br-mumix-ci -j MUMIX-CI-EGRESS\n-A FORWARD -j ts-forward\n-A FORWARD -j DOCKER-USER\n",
                "INPUT": "-P INPUT DROP\n-A INPUT -i br-mumix-ci -j DROP\n-A INPUT -j ts-input\n",
                "DOCKER-USER": "-N DOCKER-USER\n-A DOCKER-USER -i br-mumix-ci -j MUMIX-CI-EGRESS\n",
                "MUMIX-CI-EGRESS": "-N MUMIX-CI-EGRESS\n-A MUMIX-CI-EGRESS -o tailscale0 -j DROP\n" + "".join(
                    f"-A MUMIX-CI-EGRESS -d {cidr} -j DROP\n" for cidr in (
                        "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8",
                        "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4",
                    )
                ) + "-A MUMIX-CI-EGRESS -p tcp -m tcp --dport 443 -j RETURN\n-A MUMIX-CI-EGRESS -j DROP\n",
            }
            for name, content in chains.items():
                (root / name).write_text(content)
            for name, content in {
                "iptables": '#!/bin/sh\n[ "$1" = -S ] && cat "$MUMIX_TEST_RULES/$2"\n',
                "sudo": '#!/bin/sh\n[ "$1" = -n ] || exit 1\nshift\nexec "$@"\n',
            }.items():
                script = root / name
                script.write_text(content)
                script.chmod(0o700)
            env = dict(os.environ, PATH=str(root) + ":" + os.environ["PATH"], MUMIX_TEST_RULES=str(root))
            def check():
                return subprocess.run(["bash", str(ROOT / "network-check.sh")], env=env, capture_output=True, text=True)
            result = check()
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            for name, unsafe in (
                ("FORWARD", "-P FORWARD DROP\n-A FORWARD -j ts-forward\n-A FORWARD -i br-mumix-ci -j MUMIX-CI-EGRESS\n"),
                ("FORWARD", "-P FORWARD DROP\n-A FORWARD -j DOCKER-USER\n"),
                ("INPUT", "-P INPUT DROP\n-A INPUT -j ts-input\n-A INPUT -i br-mumix-ci -j DROP\n"),
                ("MUMIX-CI-EGRESS", chains["MUMIX-CI-EGRESS"].replace("-A MUMIX-CI-EGRESS -o tailscale0 -j DROP\n", "")),
                ("DOCKER-USER", "-N DOCKER-USER\n"),
                ("MUMIX-CI-EGRESS", chains["MUMIX-CI-EGRESS"].replace("--dport 443", "--dport 80")),
                ("MUMIX-CI-EGRESS", chains["MUMIX-CI-EGRESS"] + "-A MUMIX-CI-EGRESS -j ACCEPT\n"),
            ):
                with self.subTest(chain=name, unsafe=unsafe):
                    (root / name).write_text(unsafe)
                    self.assertNotEqual(check().returncode, 0)
                    (root / name).write_text(chains[name])
            (root / "MUMIX-CI-EGRESS").unlink()
            self.assertNotEqual(check().returncode, 0)

    def test_image_recovery_dispatch(self):
        # Fake Docker calls; no image pull/build or container start.
        for current, missing, consent, expected in (
            ("desired", "", "", []),
            ("", "postgres", "y", ["build", "pull postgres"]),
            ("old", "", "y", ["build"]),
            ("desired", "postgres", "y", ["pull postgres"]),
            ("", "postgres", "n", []),
        ):
            with self.subTest(current=current, missing=missing, consent=consent):
                shell = r'''
source "$1"
declare -F image_fingerprint fixture_start fixture_check start smoke >/dev/null
image_fingerprint(){ echo desired; }
docker(){
  if [[ "$1 $2" == "image inspect" ]]; then
    if [[ "$3" == --format ]]; then
      [[ -n "$CURRENT" ]] || return 1
      echo "$CURRENT"
    else
      [[ "$3" != "$MISSING" ]]
    fi
  elif [[ "$1" == compose && "$8" == config ]]; then
    echo '{"services":{"postgres":{"image":"postgres"}}}'
  elif [[ "$1" == compose && "$8" == build ]]; then
    echo build >> "$LOG"
    CURRENT=desired
  elif [[ "$1" == pull ]]; then
    echo "pull $2" >> "$LOG"
  else
    echo "unexpected Docker command: $*" >&2
    return 1
  fi
}
prepare_images
'''
                with tempfile.TemporaryDirectory() as tmp:
                    log = Path(tmp) / "calls"
                    env = dict(os.environ, CURRENT=current, MISSING=missing, LOG=str(log))
                    result = subprocess.run(["bash", "-c", shell, "_", str(ROOT / "manage.sh")],
                                            input=consent + "\n", env=env, capture_output=True, text=True)
                    self.assertEqual(result.returncode == 0, consent != "n", result.stdout + result.stderr)
                    self.assertEqual(log.read_text().splitlines() if log.exists() else [], expected)

    def test_all_products_parallel_and_fail_closed(self):
        from threading import Barrier, Lock
        spec = importlib.util.spec_from_file_location("ci_all", ROOT / "ci-all.py")
        ci_all = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(ci_all)
        for failure in (None, ("lint", "order"), ("cleanup-all", "booking")):
            with self.subTest(failure=failure):
                calls, summaries = {product: [] for product in ci_all.PRODUCTS}, []
                ready, lock = Barrier(len(ci_all.PRODUCTS), timeout=5), Lock()
                def execute(stage, product):
                    if stage == "setup":
                        ready.wait()
                    with lock:
                        calls[product].append(stage)
                    return int((stage, product) == failure)
                result = ci_all.run_all(execute, summaries.append)
                self.assertEqual(result, int(failure is not None))
                self.assertEqual(len(summaries), 1)
                for product in ci_all.PRODUCTS:
                    expected = [*ci_all.stages(product), "cleanup-all"]
                    if failure == ("lint", product):
                        expected = ["setup", "lint", "cleanup-all"]
                    self.assertEqual(calls[product], expected)
                    status = f"FAIL ({failure[0].removesuffix('-all')})" if failure and failure[1] == product else "PASS"
                    self.assertEqual(summaries[0][product], status)

    def test_full_workers_parallel_and_cleanup(self):
        from threading import Barrier
        spec = importlib.util.spec_from_file_location("ci_all", ROOT / "ci-all.py")
        ci_all = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(ci_all)
        for failure in (None, ("build", "cash"), ("integration", "order"), ("cleanup", "booking")):
            calls = {p: [] for p in ci_all.PRODUCTS}
            reports = []
            barrier = Barrier(len(ci_all.PRODUCTS), timeout=5)
            def execute(stage, product):
                if stage == "setup":
                    barrier.wait()
                calls[product].append(stage)
                return int((stage, product) == failure)
            result = ci_all.run_all(execute, reports.append, mode="full")
            self.assertEqual(result, int(failure is not None))
            self.assertEqual(len(reports), 1)
            for product in ci_all.PRODUCTS:
                self.assertEqual(calls[product][-1], "cleanup")
                self.assertEqual(reports[0][product].startswith("FAIL"), bool(failure and failure[1] == product))
            if failure == ("build", "cash"):
                self.assertEqual(calls["cash"][-3:], ["build", "security", "cleanup"])
            if failure == ("integration", "order"):
                self.assertNotIn("security", calls["order"])

    def test_wsl_full_slot_isolation(self):
        source = (ROOT / "wsl-slot-check.sh").read_text()
        for marker in ("mumix-ci-$slot", "/run/user/$uid/docker.sock", "name=rootless",
                       "systemd 2", "cgroup.controllers", "$HOME/.local/share/docker"):
            self.assertIn(marker, source)
        lifecycle = (ROOT / "wsl-ci.sh").read_text()
        self.assertIn('wsl-slot-check.sh', lifecycle)
        self.assertIn('MUMIX_CI_PRIVATE_REPO', lifecycle)
        self.assertIn('wsl-slot-check.sh "$PRODUCT" empty', lifecycle)
        pool = (ROOT / "wsl-pool.sh").read_text()
        self.assertIn("user@$uid.service.d", pool)
        self.assertIn("memory.max", pool)
        self.assertIn("pids.max", pool)
        self.assertIn("cpu.max", pool)
        self.assertIn("registration-token", pool)
        self.assertIn("verify_registry", pool)
        self.assertIn("total == 1 && ready == 1", pool)
        self.assertIn("containers=$(docker ps -aq) || die", source)
        self.assertIn("clean-workspace)", lifecycle)
        self.assertIn("ACTIONS_RUNNER_HOOK_JOB_STARTED", (ROOT / "wsl-slot-register.sh").read_text())
        for port in (53310, 53311, 53312):
            self.assertIn(f"scanner_port={port}", lifecycle)
        overlay = (ROOT.parents[1] / "infra/scanner/docker-compose.dev.yml").read_text()
        self.assertIn("127.0.0.1:${SHARED_SCANNER_DEV_PORT:-53310}:3310", overlay)

    def test_lightweight_fixture_isolation(self):
        runner = (ROOT / "wsl-ci.sh").read_text()
        integration = (ROOT / "integration.sh").read_text()
        for product, port in (("order", 55441), ("booking", 55442), ("cash", 55443)):
            self.assertIn(f"{product}) echo {port}", runner)
            self.assertIn(f"{product}) PGPORT={port}", integration)
        self.assertIn('cluster_name=mumix-ci-disposable-$product', runner)
        self.assertIn('mumix-v1-npm-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}-${2:?}',
                      (ROOT / "ci-light.sh").read_text())

    def test_registration_token_host_only(self):
        import io
        import json
        from unittest.mock import Mock
        from urllib.error import HTTPError

        spec = importlib.util.spec_from_file_location("registration", ROOT / "registration-token.py")
        registration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(registration)
        fake_pat = "github_pat_" + "a" * 30
        fake_token = "fixture_registration_123456"
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ".env"
            with self.assertRaises(registration.ConfigError):
                registration.read_pat(path)
            path.write_text("GITHUB_PAT=" + fake_pat + "\n")
            path.chmod(0o600)
            self.assertEqual(registration.read_pat(path), fake_pat)
            link = Path(tmp) / "link"
            link.symlink_to(path)
            with self.assertRaises(registration.ConfigError):
                registration.read_pat(link)
            path.chmod(0o644)
            with self.assertRaises(registration.ConfigError):
                registration.read_pat(path)
            path.chmod(0o600)
            for value in ("GITHUB_PAT=$(touch bad)", "GITHUB_PAT=" + fake_pat + "\nEXTRA=1",
                          "GITHUB_PAT=" + fake_pat + "\nGITHUB_PAT=" + fake_pat):
                path.write_text(value)
                with self.assertRaises(registration.ConfigError):
                    registration.read_pat(path)
        response = Mock()
        response.status = 201
        response.read.return_value = json.dumps({"token": fake_token}).encode()
        opener = Mock()
        opener.open.return_value.__enter__ = Mock(return_value=response)
        opener.open.return_value.__exit__ = Mock(return_value=False)
        self.assertEqual(registration.registration_token(fake_pat, opener), fake_token)
        request = opener.open.call_args.args[0]
        self.assertEqual(request.full_url, registration.URL)
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.get_header("Authorization"), "Bearer " + fake_pat)
        for status in (401, 403, 302):
            opener.open.side_effect = HTTPError(registration.URL, status, "failure", {}, io.BytesIO(b""))
            with self.assertRaises(registration.ConfigError) as caught:
                registration.registration_token(fake_pat, opener)
            self.assertNotIn(fake_pat, str(caught.exception))
        opener.open.side_effect = None
        for invalid in (b"not-json", b'{"token":null}', json.dumps({"token": fake_pat}).encode()):
            response.read.return_value = invalid
            with self.assertRaises(registration.ConfigError):
                registration.registration_token(fake_pat, opener)
        self.assertIsNone(registration.NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.com"))

    def test_cash_lightweight_database_coverage(self):
        repo = ROOT.parents[1]
        source = (ROOT / "integration.sh").read_text()
        cash = source.split("  cash)\n", 1)[1]
        line = next(line for line in cash.splitlines() if "node --import tsx --test" in line)
        actual = {part for part in line.split() if part.startswith("tests/integration/")}
        directory = repo / "apps/cash/tests/integration"
        excluded = {"finance-storage.test.ts", "functional-parity-storage.test.ts",
                    "proofs.test.ts", "storage.test.ts"}
        expected = {"tests/integration/" + path.name for path in directory.glob("*.test.ts")
                    if path.name not in excluded}
        self.assertEqual(actual, expected)
        self.assertTrue(all((directory / name).is_file() for name in excluded))
        self.assertIn("npm run test:security", cash)

    def test_platform_runtime_logging_and_storage_health(self):
        # Static source contract. Docker Compose resolution and runtime probes
        # remain separate, because CI Light has no Docker socket.
        repo = ROOT.parents[1]
        cases = {
            "apps/landing/docker-compose.yml": ("frontend",),
            "apps/order/docker-compose.yml": ("frontend", "postgres", "minio"),
            "apps/booking/docker-compose.yml": ("frontend", "postgres", "minio"),
            "apps/cash/docker-compose.runtime.yml": ("frontend", "postgres", "minio"),
            "infra/scanner/docker-compose.yml": ("scanner",),
        }
        import re
        for filename, names in cases.items():
            with self.subTest(file=filename):
                source = (repo / filename).read_text()
                self.assertIn("driver: local", source)
                self.assertRegex(source, r"max-size: ['\"]10m['\"]")
                self.assertRegex(source, r"max-file: ['\"]3['\"]")
                for name in names:
                    block = re.search(rf"(?m)^  {name}:\n(.*?)(?=^  [a-z][a-z-]*:\n|^[a-z][a-z-]*:|\Z)",
                                      source.split("services:\n", 1)[1], re.S)
                    self.assertIsNotNone(block, name)
                    self.assertRegex(block.group(1), r"logging:|<<: \*(node-service|postgres|persistent)")
                if "minio" in names:
                    block = re.search(r"(?ms)^  minio:\n(.*?)(?=^  [a-z][a-z-]*:\n|^[a-z][a-z-]*:|\Z)",
                                      source.split("services:\n", 1)[1])
                    self.assertIsNotNone(block)
                    self.assertIn("healthcheck:", block.group(1))
                    self.assertIn("mc ready", block.group(1))

    def test_shell_syntax(self):
        files = sorted(ROOT.glob("*.sh")) + [ROOT.parents[1] / "apps/order/tests/integration/run.sh"]
        self.assertGreaterEqual(len(files), 6)
        for path in files:
            with self.subTest(file=path.name):
                result = subprocess.run(["bash", "-n", str(path)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)

if __name__ == "__main__":
    unittest.main()
