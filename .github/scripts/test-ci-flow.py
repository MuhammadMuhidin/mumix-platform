"""Protect ordered CI phases and exercise the final fail-closed gate without Docker."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = (ROOT / ".github/workflows/ci-runner.yml").read_text()
GATES = ("landing", "cash", "order", "booking", "kos", "laundry", "absen", "operations")


def job(name):
    return (ROOT / "infra/runner/full" / (name + ".sh")).read_text()


def ordered(source, *markers):
    position = 0
    for marker in markers:
        position = source.index(marker, position) + len(marker)


class FlowTests(unittest.TestCase):
    def test_single_full_parallel_workflow(self):
        self.assertEqual(sorted(p.name for p in (ROOT / ".github/workflows").glob("*.yml")), ["ci-runner.yml"])
        source = WORKFLOW
        self.assertIn("workflow_dispatch:", source)
        self.assertNotRegex(source, r"(?m)^  (push|pull_request|pull_request_target|schedule|workflow_call):")
        self.assertIn("options: [all, landing, order, booking, cash, kos, laundry, absen, shared]", source)
        self.assertEqual(re.findall(r"(?m)^  ([a-z_]+):$", source.split("\njobs:\n", 1)[1]),
                         ["preparation", "landing", "order", "booking", "cash", "kos", "laundry", "absen", "shared", "finish"])
        self.assertIn("group: mumix-linux-64", source)
        self.assertIn("contents: read", source)
        self.assertNotIn("continue-on-error:", source)
        self.assertEqual(re.findall(r"(?m)^    runs-on: (.+)$", source), ["self-hosted"] * 10)
        for job in (*GATES[:-1], "shared"):
            job_body = re.search(rf"(?ms)^  {job}:\n(.*?)(?=^  [a-z_]+:\n|\Z)", source).group(1)
            self.assertEqual(re.findall(r'node-version: "([^"]+)"', job_body), ["24.24.0"], job)
        for product in GATES[:-1]:
            section = re.search(rf"(?ms)^  {product}:\n(.*?)(?=^  [a-z_]+:\n|\Z)", source).group(1)
            self.assertIn("needs: preparation", section)
            self.assertIn("runs-on: self-hosted", section)
            self.assertIn(f"inputs.product == '{product}'", section)
            self.assertIn("persist-credentials: false", section)
            ordered(section, "ubuntu-ci.sh preflight", "ubuntu-ci.sh start-full",
                    *(f"full/{product}.sh {stage}" for stage in ("setup", "lint", "typecheck", "unit", "build", "integration", "e2e", "security", "cleanup")),
                    "ubuntu-ci.sh stop-full", "ubuntu-ci.sh assert-clean")
            self.assertIn("if: always() && steps.preflight.outputs.ready == 'true'", section)
        self.assertIn("needs: [preparation, landing, order, booking, cash, kos, laundry, absen, shared]", source)
        self.assertIn("infra/runner/final-gate.py", source)
        self.assertIn("ubuntu-ci.sh finish", source)
        self.assertEqual(source.count("MUMIX_CI_DAEMON_ID: ${{ needs.preparation.outputs.daemon }}"), 9)
        self.assertIn("scan-source.sh shared", source)
        shared = re.search(r"(?ms)^  shared:\n(.*?)(?=^  finish:)", source).group(1)
        self.assertNotIn("inputs.product", shared)
        common = (ROOT / "infra/runner/ci-shared.sh").read_text()
        for command in ("design-system/sync-brand.py --check", "packages/shared-smtp/sync.py --check",
                        "node --test packages/shared-smtp/*.test.mjs"):
            self.assertEqual(common.count(command), 1)

    def test_parallel_product_scripts_and_ordered_phases(self):
        for product in GATES[:-1]:
            source = job(product)
            self.assertEqual(re.findall(r"(?m)^  (setup|lint|typecheck|unit|build|integration|e2e|security|cleanup)\)$", source),
                             ["setup", "lint", "typecheck", "unit", "build", "integration", "e2e", "security", "cleanup"])
        ordered(job("landing"), "01 · Setup — Preflight", "01 · Setup — Install", "02 · Lint", "03 · Typecheck", "04 · Unit", "05 · Production", "06 · Integration", "07 · Source", "07 · Scan", "08 · Cleanup")
        ordered(job("cash"), "01 · Setup — Preflight", "01 · Setup — Install", "02 · Lint", "03 · Typecheck",
                "04 · Unit", "05 · Production", "06 · Prepare", "06 · Integration", "07 · Security", "08 · Cleanup")
        for name in ("order", "booking", "kos", "laundry", "absen"):
            ordered(job(name), *(f"--ci-phase {phase}" for phase in
                ("preflight", "install", "lint", "typecheck", "unit", "build", "integration",
                 "e2e", "dependency", "source", "image", "cleanup")))

    def test_landing_runtime_port_and_unprivileged_nginx_contract(self):
        landing = ROOT / "apps/landing"
        dockerfile = (landing / "Dockerfile").read_text()
        main = (landing / "nginx/nginx.conf").read_text()
        server = (landing / "nginx/default.conf").read_text()
        compose = (landing / "docker-compose.yml").read_text()
        deploy = (ROOT / "infra/deploy/landing.sh").read_text()
        ordered(dockerfile, "COPY --chmod=0644 nginx/nginx.conf /etc/nginx/nginx.conf",
                "COPY --chmod=0644 nginx/default.conf /etc/nginx/conf.d/default.conf",
                "COPY --from=build --chmod=u=rwX,go=rX /app/dist/",
                "USER nginx", "RUN nginx -t", "EXPOSE 8080")
        self.assertNotRegex(main, r"(?m)^\s*user\s")
        self.assertIn("pid /tmp/nginx.pid;", main)
        for name in ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"):
            self.assertIn(f"{name}_temp_path /tmp/", main)
        self.assertIn("listen 8080;", server)
        self.assertIn("http://127.0.0.1:8080/healthz", compose)
        self.assertIn("http://127.0.0.1:8080/", deploy)
        runtime = job("landing")
        self.assertIn("http://landing-frontend:8080/missing-page", runtime)
        self.assertIn('redirect:"manual"', runtime)
        self.assertIn('r.status !== 404 || r.headers.has("location")', runtime)
        self.assertIn("docker compose logs --no-color --tail=100 frontend", job("landing"))

    def test_landing_runtime_security_patch_contract(self):
        dockerfile = (ROOT / "apps/landing/Dockerfile").read_text()
        runtime = dockerfile.split("FROM nginx:stable-alpine@", 1)[1]
        ordered(runtime, "USER root", "RUN --mount=type=secret,id=build_ca",
                "SSL_CERT_FILE=/run/secrets/build_ca", "apk add --no-cache --upgrade",
                "'busybox>=1.37.0-r33'",
                "'busybox-binsh>=1.37.0-r33'",
                "'ssl_client>=1.37.0-r33'",
                "'libcrypto3>=3.5.10-r0'",
                "'libssl3>=3.5.10-r0'",
                "'libxml2>=2.13.9-r5'",
                "USER nginx", "RUN nginx -t")
        source = job("landing")
        ordered(source, "05 · Production build", "06 · Integration",
                "07 · Source security", "07 · Scan tested runtime image", "08 · Cleanup")
        self.assertIn("scan-images.sh landing-frontend:local", source)
        self.assertIn("npm audit --package-lock-only --audit-level=high", source)
        self.assertIn("npm audit --prefix tooling --package-lock-only --audit-level=high", source)

    def test_full_ci_includes_browser_regression(self):
        for product in ("order", "booking", "kos", "laundry", "absen"):
            self.assertIn("CI_RUN_E2E=true", job(product))
            self.assertIn("--ci-phase e2e", job(product))
        self.assertIn("make test-e2e", job("cash"))
        self.assertIn("node landing.mjs", job("landing"))

    def test_order_collects_tail_failures_without_passing_them(self):
        source = job("order")
        for phase in ("dependency", "source", "image"):
            self.assertIn(f"--ci-phase {phase} || failed=1", source)
        self.assertIn('exit "$failed"', source)
        self.assertNotIn("continue-on-error:", source)
        runner = ROOT / ".github/scripts/run-product-phases.sh"
        shell = r'''
set -euo pipefail
phase_product="$3"
phase_collect_tail_failures=true
source "$1"
phase_preflight() { :; }
phase_install() { :; }
phase_lint() { :; }
phase_typecheck() { :; }
phase_unit() { :; }
phase_build() { :; }
phase_integration() { test "${FAIL_INTEGRATION:-0}" = 0; }
phase_e2e() { return 17; }
phase_dependency() { return 19; }
phase_source() { false; echo "must not reach"; }
phase_image() { echo "image ran"; }
phase_cleanup() { :; }
run_product_phases --ci-phase "$2"
'''
        for product in ("order", "booking"):
            with tempfile.TemporaryDirectory() as directory:
                env = dict(os.environ, GITHUB_ACTIONS="true", RUNNER_ENVIRONMENT="self-hosted", GITHUB_EVENT_NAME="workflow_dispatch", MUMIX_UBUNTU_CI="1",
                           RUNNER_TEMP=directory, FAIL_INTEGRATION="0", CI_RUN_E2E="true")
                def run(phase, **overrides):
                    return subprocess.run(["bash", "-c", shell, "_", str(runner), phase, product],
                                          cwd=ROOT, env=dict(env, **overrides), capture_output=True, text=True)
                for phase in ("preflight", "install", "lint", "typecheck", "unit", "build"):
                    self.assertEqual(run(phase).returncode, 0, phase)
                self.assertNotEqual(run("integration", FAIL_INTEGRATION="1").returncode, 0)
                self.assertNotEqual(run("e2e").returncode, 0)
                self.assertEqual(run("integration").returncode, 0)
                self.assertEqual(run("e2e").returncode, 17)
                self.assertNotEqual(run("source").returncode, 0)  # cannot jump over dependency
                if product == "order":
                    self.assertEqual(run("dependency").returncode, 19)
                    failed = run("source")
                    self.assertEqual(failed.returncode, 1)
                    self.assertNotIn("must not reach", failed.stdout)
                    image = run("image")
                    self.assertEqual(image.returncode, 0)
                    self.assertIn("image ran", image.stdout)
                else:
                    self.assertNotEqual(run("dependency").returncode, 0)
                    self.assertNotEqual(run("image").returncode, 0)
                self.assertEqual(run("cleanup").returncode, 0)

    def test_routine_phases_skip_browser_but_require_integration(self):
        runner = ROOT / ".github/scripts/run-product-phases.sh"
        shell = r'''
set -euo pipefail
phase_product="$3"
phase_collect_tail_failures=true
source "$1"
for phase in preflight install lint typecheck unit build dependency source image cleanup; do
  eval "phase_$phase() { :; }"
done
phase_integration() { test "${FAIL_INTEGRATION:-0}" = 0; }
phase_e2e() { return 99; }
run_product_phases --ci-phase "$2"
'''
        for product in ("order", "booking"):
            with tempfile.TemporaryDirectory() as directory:
                env = dict(os.environ, GITHUB_ACTIONS="true", RUNNER_ENVIRONMENT="self-hosted", GITHUB_EVENT_NAME="workflow_dispatch", MUMIX_UBUNTU_CI="1",
                           RUNNER_TEMP=directory, CI_RUN_E2E="false")
                def run(phase, **overrides):
                    return subprocess.run(["bash", "-c", shell, "_", str(runner), phase, product],
                                          cwd=ROOT, env=dict(env, **overrides), capture_output=True, text=True)
                for phase in ("preflight", "install", "lint", "typecheck", "unit", "build"):
                    self.assertEqual(run(phase).returncode, 0, phase)
                self.assertNotEqual(run("integration", FAIL_INTEGRATION="1").returncode, 0)
                self.assertNotEqual(run("dependency").returncode, 0)
                self.assertEqual(run("integration").returncode, 0)
                self.assertNotEqual(run("e2e").returncode, 0)
                self.assertNotEqual(run("e2e", CI_RUN_E2E="true").returncode, 0)
                self.assertNotEqual(run("dependency", CI_RUN_E2E="true").returncode, 0)
                for phase in ("dependency", "source", "image", "cleanup"):
                    self.assertEqual(run(phase).returncode, 0, phase)

    def test_postgres_role_probe_fails_closed(self):
        probe = ROOT / "infra/docker/verify-postgres-roles.sh"
        with tempfile.TemporaryDirectory() as directory:
            fake = Path(directory) / "psql"
            fake.write_text("""#!/bin/sh
case "$PGPASSWORD" in
  fixture-invalid) [ "$MODE" = trust ] && echo 1 && exit 0; exit 1 ;;
  fixture) ;;
  *) exit 1 ;;
esac
case "$MODE" in
  missing) exit 1 ;;
  privileged) echo f ;;
  *) echo t ;;
esac
""")
            fake.chmod(0o700)
            env = dict(os.environ, PATH=directory + ":" + os.environ["PATH"],
                       ROLE_PASSWORD="fixture")
            for mode in ("normal", "trust", "missing", "privileged"):
                result = subprocess.run(["sh", str(probe), "postgres", "test", "fixture_role", "ROLE_PASSWORD"],
                                        env=dict(env, MODE=mode), capture_output=True, text=True)
                self.assertEqual(result.returncode == 0, mode == "normal", mode)
                self.assertNotIn("fixture-invalid", result.stdout + result.stderr)
            result = subprocess.run(["sh", str(probe), "postgres", "test"], env=env, capture_output=True)
            self.assertNotEqual(result.returncode, 0)

    def test_cash_operator_engine_is_prepared_before_nonroot_runtime(self):
        source = (ROOT / "apps/cash/Dockerfile").read_text()
        operator = source.split(" AS operator", 1)[1].split("FROM base AS build", 1)[0]
        ordered(operator, "COPY --from=base /usr/local/bin/node /usr/bin/node",
                "apk add --no-cache libssl3 libcrypto3 libstdc++",
                'test "$(node --version)" = v24.24.0',
                "test -s /usr/lib/libssl.so.3", "test -s /usr/lib/libcrypto.so.3",
                "--mount=type=bind,from=base,source=/usr/local/lib/node_modules/npm,target=/opt/npm",
                "node /opt/npm/bin/npm-cli.js ci",
                "test ! -e /opt/npm/bin/npm-cli.js && ! command -v npm", "schema-engine-*openssl-3.0.x",
                "mkdir -p /usr/local/bin /tmp", "chmod 1777 /tmp", "install -m 0755",
                "PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine",
                "USER 65532:65532", "RUN --network=none test -w /tmp",
                "test ! -w /usr/local/bin/prisma-schema-engine", "prisma migrate diff",
                "test ! -w node_modules/@prisma/engines")
        self.assertNotIn("chmod -R 777", operator)
        self.assertIn("bash infra/verify-runtime.sh", job("cash"))
        runtime = (ROOT / "apps/cash/infra/verify-runtime.sh").read_text()
        ordered(runtime, "docker-compose.runtime.yml", "migrate status", "--pull never migrate\n",
                "up -d --no-deps --no-build --wait", "ReadonlyRootfs", "/api/health/live", "/api/health/ready")
        self.assertIn("bash infra/verify-runtime.sh cleanup", job("cash"))
        self.assertNotRegex(operator, r"apk add [^\n]*\sopenssl\s")
        self.assertIn("steps.build.outcome == 'success' || steps.build.outcome == 'failure'", WORKFLOW)
        build = (ROOT / "apps/cash/infra/build.sh").read_text()
        ordered(build, "for target in operator runtime", "if ! docker build",
                "failed=1", 'exit "$failed"')
        self.assertIn("ci_disposable", build)
        security = (ROOT / "apps/cash/infra/security.sh").read_text()
        ordered(security, "Missing tested local image", "failed=1", "--severity HIGH,CRITICAL --exit-code 1", 'exit "$failed"')

    def test_browser_bootstrap_preserves_audited_accounts(self):
        booking = (ROOT / "apps/booking/infra/verify-release.sh").read_text()
        ordered(booking, 'migrate scripts/verify-roles.mjs', 'infra/retire-runtime.sql',
                'legacy="${db}_legacy"', 'upgrade="${db}_upgrade"',
                'migrate tests/upgrade.mjs', 'pg_dump -U postgres -Fc "$legacy"',
                'createdb -U postgres "$upgrade"', 'pg_restore --exit-on-error --single-transaction',
                'POSTGRES_DB="$upgrade" postgres sh <infra/init-db.sh', 'for attempt in 1 2',
                'BOOKING_DB_NAME="$upgrade"', 'migrate scripts/verify-roles.mjs',
                'infra/retire-runtime.sql', 'Preserved tenant',
                'BOOKING_DB_NAME="$upgrade" dc --profile provision run --rm -T --no-deps -e BOOKING_TEST_ONLY=1 migrate --test',
                'scripts/admin.mjs fixture-admin')
        init = (ROOT / "apps/booking/infra/init-db.sh").read_text()
        self.assertIn("REVOKE ALL ON DATABASE %I FROM PUBLIC", init)
        self.assertNotIn("booking_runtime:", booking)
        order = (ROOT / "apps/order/tests/e2e/run.sh").read_text()
        ordered(order, 'stop frontend', 'CREATE DATABASE order_lifecycle TEMPLATE "order"',
                'REVOKE ALL ON DATABASE order_lifecycle FROM PUBLIC',
                'export ORDER_TEST_DATABASE=order\n', 'test-results/admin-and-ui',
                'tests/e2e/lifecycle.compose.yml', 'export ORDER_TEST_DATABASE=order_lifecycle',
                'test-results/lifecycle', 'up -d --no-build --no-deps --wait frontend')
        self.assertNotIn("customer_password_rate_limits", order)
        self.assertNotRegex(order, r"(?i)(DELETE FROM|TRUNCATE)\s+accounts")
        ordered(order, 'ORDER_TEST_ADMIN_FILE', 'ci-admin-[0-9a-f]{12}', 'admin_args=(reset-password)',
                'scripts/admin.mjs "$E2E_ADMIN_USERNAME" "${admin_args[@]}"')
        self.assertEqual((ROOT / "apps/order/infra/verify-release.sh").read_text().count(
            'ORDER_TEST_ADMIN_FILE="$phase_root/admin-username"'), 2)

    def test_postgres_17_security_candidate(self):
        for product in ("cash", "booking", "kos", "laundry", "absen", "order"):
            root = ROOT / "apps" / product
            source = (root / "infra/postgres.Dockerfile").read_text()
            ordered(source, "FROM postgres:17.12-alpine3.24@sha256:",
                    "apk add --no-cache --upgrade",
                    "'busybox>=1.37.0-r33'",
                    "'busybox-binsh>=1.37.0-r33'",
                    "'ssl_client>=1.37.0-r33'",
                    "'krb5-libs>=1.22.4-r0'",
                    "rm -f /usr/local/bin/gosu",
                    "COPY --chmod=0555 init-db.sh /docker-entrypoint-initdb.d/01-roles.sh",
                    "USER 70:70", "RUN --network=none", "postgres (PostgreSQL) 17.12")
            self.assertIn("17.12-alpine-20261217", (root / "docker-compose.yml").read_text())
        self.assertIn("17.12-alpine-20261217", (ROOT / "apps/cash/infra/build-dependencies.sh").read_text())
        self.assertIn("grep -Ex '170012'", job("cash"))

    def test_shared_scanner_contract(self):
        root = ROOT / "infra/scanner"
        scanner = (root / "docker-compose.yml").read_text()
        self.assertIn("name: shared", scanner)
        self.assertIn("image: shared-scanner:20261217-shared1", scanner)
        self.assertIn("scanner_updates:", scanner)
        self.assertIn("scanner_signatures:", scanner)
        self.assertIn("internal: true", scanner)
        self.assertNotIn("ports:", scanner)
        self.assertIn("cap_drop: [ALL]", scanner)
        self.assertIn("SHARED_SCANNER_MEMORY:-4g", scanner)
        self.assertIn("infra/scanner/manage.sh", (ROOT / "infra/deploy/product.sh").read_text())
        dockerfile = (root / "Dockerfile").read_text()
        self.assertIn("USER clamav", dockerfile)
        self.assertIn("EnableShutdownCommand no", dockerfile)
        self.assertIn("test -w /var/lib/clamav", dockerfile)
        for product in ("cash", "order", "booking"):
            base = (ROOT / f"apps/{product}/docker-compose.yml").read_text()
            prod = (ROOT / f"apps/{product}/docker-compose.prod.yml").read_text()
            self.assertNotIn("\n  scanner:", base)
            self.assertNotIn("\n  scanner:", prod)
            self.assertNotIn("local-scanner", prod)
            self.assertIn("CLAMAV_HOST: shared-scanner", base)
            self.assertIn("name: shared_scanner", prod)
        self.assertNotIn("shared-scanner", job("landing"))
        self.assertIn("infra/scanner/probe.mjs", job("cash"))
        for product in ("booking", "order"):
            self.assertIn("infra/scanner/probe.mjs", (ROOT / f"apps/{product}/infra/verify-release.sh").read_text())

    def test_canonical_docker_resource_names(self):
        expected = {
            "shared": ({"scanner"}, {"scanner", "scanner_updates"}, {"scanner_signatures"}),
            "landing": ({"frontend"}, {"proxy"}, set()),
            "order": ({"frontend", "postgres", "minio", "postgres-init", "storage-init", "migrate"},
                      {"private", "front", "shared_scanner"}, {"postgres_data", "minio_data"}),
            "booking": ({"frontend", "postgres", "minio", "storage-init", "migrate"},
                        {"private", "front", "shared_scanner"}, {"postgres_data", "minio_data"}),
            "cash": ({"frontend", "postgres", "minio", "storage-init"},
                     {"private", "front", "shared_scanner"}, {"postgres_data", "minio_data"}),
        }
        for p in ("kos", "laundry", "absen"):
            expected[p] = ({"frontend", "postgres", "migrate"}, {"private", "front"}, {"postgres_data"})
        def keys(source, section):
            match = re.search(r"(?m)^" + section + r":\n([\s\S]*?)(?=^\S|\Z)", source)
            return set(re.findall(r"(?m)^  ([a-z][a-z0-9_-]*):", match.group(1))) if match else set()
        volumes, networks, containers = set(), set(), set()
        for project, (services, network_keys, volume_keys) in expected.items():
            directory = ROOT / ("infra/scanner" if project == "shared" else f"apps/{project}")
            source = (directory / "docker-compose.yml").read_text()
            self.assertIn(f"name: {project}\n", source)
            self.assertEqual(keys(source, "services"), services)
            self.assertEqual(keys(source, "networks"), network_keys)
            self.assertEqual(keys(source, "volumes"), volume_keys)
            self.assertNotRegex(source, r"(?m)^\s+hostname:")
            for service in services:
                container = f"{project}-{service}"
                self.assertTrue("container_name: " + container in source or
                                "container_name: ${COMPOSE_PROJECT_NAME:-" + project + "}-" + service in source)
                containers.add(container)
            volumes |= {f"{project}_{key}" for key in volume_keys}
            networks |= {key if key in {"proxy", "shared_scanner"} else f"{project}_{key}" for key in network_keys}
            if project in {"order", "booking", "cash"}:
                overlay = (directory / "docker-compose.prod.yml").read_text()
                self.assertIn("name: shared_scanner", overlay)
                self.assertIn(f"aliases: [{project}-frontend]", overlay)
                self.assertNotIn("local-scanner", overlay)
            if project in {"kos", "laundry", "absen"}:
                overlay = (directory / "docker-compose.prod.yml").read_text()
                self.assertIn(f"aliases: [{project}-frontend]", overlay)
                self.assertNotIn("shared_scanner", overlay + source)
            if project in {"order", "booking", "cash"}:
                self.assertIn("CLAMAV_HOST: shared-scanner", source)
                self.assertIn('CLAMAV_PORT: "3310"', source)
        cash_runtime = (ROOT / "apps/cash/docker-compose.runtime.yml").read_text()
        self.assertIn("container_name: ${COMPOSE_PROJECT_NAME:-cash}-migrate", cash_runtime)
        containers.add("cash-migrate")
        self.assertEqual(len(containers), 27)
        self.assertEqual(len(networks), 15)
        self.assertEqual(len(volumes), 10)
        self.assertTrue(all(re.fullmatch(r"[a-z][a-z0-9_]*", name) for name in networks | volumes))

    def test_final_gate_rejects_failed_cancelled_or_missing_jobs(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("gate", ROOT / "infra/runner/final-gate.py")
        gate = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(gate)
        for selection in ("all", "shared", *gate.PRODUCTS):
            results = {"preparation": {"result": "success"}, "shared": {"result": "success"}, **{
                p: {"result": "success" if selection in ("all", p) else "skipped"} for p in gate.PRODUCTS}}
            self.assertTrue(gate.verify(selection, results)[1])
            for name, state in results.items():
                for bad in ("failure", "cancelled", "skipped", "success"):
                    if bad != state["result"]:
                        self.assertFalse(gate.verify(selection, dict(results, **{name: {"result": bad}}))[1])
            with self.assertRaises(ValueError):
                gate.verify(selection, {})

    def test_shared_scanner_lifecycle(self):
        lifecycle = (ROOT / "infra/runner/ubuntu-ci.sh").read_text()
        ordered(lifecycle, "start-full)", "manage.sh build", "manage.sh start-dev",
                "stop-full)", "manage.sh cleanup-ci-dev", "verify_clean")
        scanner = (ROOT / "infra/scanner/manage.sh").read_text()
        self.assertIn("MUMIX_FULL_WORKER", scanner)
        self.assertIn('"${compose[@]}" up -d --no-build --wait --wait-timeout 420 scanner', scanner)
        self.assertIn('cleanup-ci-dev) hosted_ci; guard_resources; exec "${compose[@]}" down --volumes', scanner)
        self.assertNotIn("start-light)", lifecycle)
        self.assertNotIn("stop-light)", lifecycle)
        self.assertNotIn("mumix-v1-light", lifecycle)
        ci_env = (ROOT / "infra/runner/ci-environment.sh").read_text()
        self.assertNotIn("github-hosted", ci_env)
        workflow = (ROOT / ".github/workflows/ci-runner.yml").read_text()
        self.assertNotIn("github-hosted", workflow)
        self.assertNotIn("ubuntu-latest", workflow)


if __name__ == "__main__":
    unittest.main()
