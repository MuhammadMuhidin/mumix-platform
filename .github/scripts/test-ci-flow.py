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
WORKFLOW = (ROOT / ".github/workflows/ci.yml").read_text()
GATES = ("landing", "wedding", "cash", "order", "booking", "operations")


def job(name):
    match = re.search(rf"^  {name}:\n(.*?)(?=^  [a-z_]+:\n|\Z)", WORKFLOW, re.M | re.S)
    # Inputs also have two-space keys; CI job names are unique in this file.
    if not match:
        raise AssertionError(f"Missing job {name}")
    return match.group(1)


def ordered(source, *markers):
    position = 0
    for marker in markers:
        position = source.index(marker, position) + len(marker)


class FlowTests(unittest.TestCase):
    def test_workflow_manual_selection(self):
        self.assertEqual(sorted(p.name for p in (ROOT / ".github/workflows").glob("*.yml")), ["ci-light.yml", "ci.yml"])
        self.assertIn("options: [all, landing, wedding, cash, order, booking]", WORKFLOW)
        self.assertNotRegex(WORKFLOW, r"(?m)^  (push|pull_request|schedule|workflow_call):")
        self.assertNotRegex(WORKFLOW, r"inputs\.(run_e2e|run_drill|package_release)")

    def test_lightweight_workflow_remains_manual_and_isolated(self):
        source = (ROOT / ".github/workflows/ci-light.yml").read_text()
        self.assertIn("workflow_dispatch:", source)
        self.assertNotRegex(source, r"(?m)^  (push|pull_request|pull_request_target|schedule|workflow_call):")
        self.assertIn("runs-on: [mumix-ci-light]", source)
        self.assertIn("contents: read", source)
        self.assertIn("persist-credentials: false", source)
        self.assertIn("timeout-minutes: ${{ inputs.product == 'all' && 150 || 30 }}", source)
        self.assertNotIn("continue-on-error:", source)
        self.assertIn("if: always()", source)
        self.assertNotRegex(source, r"(?im)^\s*(?:run: )?docker\s")
        self.assertIn("Not a release attestation", source)
        self.assertIn("options: [all, landing, wedding, order, booking, cash]", source)
        self.assertIn("run: python3 -B infra/runner/ci-all.py", source)
        self.assertIn("if: always() && inputs.product != 'all'", source)
        self.assertEqual(source.count("name: Shared Contracts"), 1)
        ordered(source, "name: Preparation", "name: Shared Contracts",
                "name: Setup", "name: Lint", "name: Typecheck", "name: Unit Test",
                "name: Integration Test", "name: Security Audit",
                "name: Cleanup", "name: Final Verification")
        for command in ("design-system/sync-brand.py --check",
                        "packages/shared-smtp/sync.py --check",
                        "node --test packages/shared-smtp/*.test.mjs",
                        "infra/runner/test-contract.py"):
            self.assertEqual(source.count(command), 1)
        self.assertIn('cleanup-all "$PRODUCT"', source)

    def test_product_order(self):
        jobs = re.findall(r"(?m)^  ([a-z0-9_]+):$", WORKFLOW.split("\njobs:\n", 1)[1])
        self.assertEqual(jobs, ["scope", "landing", "wedding", "cash", "order", "booking", "verification"])
        for name in GATES[:-1]:
            self.assertIn("needs: scope", job(name))
        self.assertIn("id: operations", job("scope"))
        self.assertNotIn("continue-on-error:", job("scope"))
        for name in GATES[:-1]:
            self.assertIn("!cancelled() && needs.scope.outputs." + name, job(name))
        stages = ("Setup", "Lint", "Typecheck", "Unit Test", "Build",
                  "Integration Test", "Security Scan", "Cleanup")
        expected = [f"{index:02d} · {name}" for index, name in enumerate(stages, 1)]
        for product in GATES[:-1]:
            source = job(product)
            self.assertEqual(re.findall(r"(?m)^      - name: (0[1-8] · .+)$", source),
                             expected, product)
            self.assertRegex(source, r"(?m)^      - name: 08 · Cleanup\n        if: always\(\)")
            self.assertNotIn("continue-on-error:", source)
        ordered(job("landing"), "01 · Setup — Preflight", "01 · Setup — Install", "02 · Lint", "03 · Typecheck", "04 · Unit", "05 · Production", "06 · Integration", "07 · Source", "07 · Scan", "08 · Cleanup")
        ordered(job("wedding"), "01 · Setup — Check shell", "01 · Setup — Install locked service",
                "02 · Lint", "03 · Typecheck", "04 · Unit", "05 · Create isolated CI configuration",
                "05 · Prepare disposable runner build storage", "05 · Build production containers", "06 · Service integration", "06 · Apply independent",
                "07 · Scan", "07 · Source security", "08 · Cleanup")
        ordered(job("cash"), "01 · Setup — Preflight", "01 · Setup — Install", "02 · Lint", "03 · Typecheck",
                "04 · Unit", "05 · Production", "06 · Prepare", "06 · Integration",
                "07 · Security", "08 · Cleanup")
        for name in ("order", "booking"):
            ordered(job(name), *(f"--ci-phase {phase}" for phase in
                ("preflight", "install", "lint", "typecheck", "unit", "build", "integration",
                 "dependency", "source", "image", "cleanup")))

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
        self.assertNotRegex(main, r"(?m)^\\s*user\\s")
        self.assertIn("pid /tmp/nginx.pid;", main)
        for name in ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"):
            self.assertIn(f"{name}_temp_path /tmp/", main)
        self.assertIn("listen 8080;", server)
        self.assertIn("http://127.0.0.1:8080/healthz", compose)
        self.assertIn("http://127.0.0.1:8080/", deploy)
        self.assertIn("http://landing-frontend:8080/demo/old", job("landing"))
        ordered(job("landing"), "Show Landing runtime diagnostics on failure", "08 · Cleanup")

    def test_landing_runtime_security_patch_contract(self):
        dockerfile = (ROOT / "apps/landing/Dockerfile").read_text()
        runtime = dockerfile.split("FROM nginx:stable-alpine@", 1)[1]
        ordered(runtime, "USER root", "RUN --mount=type=secret,id=build_ca",
                "SSL_CERT_FILE=/run/secrets/build_ca", "apk add --no-cache --upgrade",
                "'busybox>=1.37.0-r32'",
                "'busybox-binsh>=1.37.0-r32'",
                "'ssl_client>=1.37.0-r32'",
                "'libcrypto3>=3.5.10-r0'",
                "'libssl3>=3.5.10-r0'",
                "'libxml2>=2.13.9-r5'",
                "USER nginx", "RUN nginx -t")
        source = job("landing")
        ordered(source, "05 · Production build", "06 · Integration",
                "07 · Source security", "07 · Scan tested runtime image", "08 · Cleanup")
        self.assertIn("scan-images.sh landing-frontend:local", source)

    def test_wedding_storage_build_keeps_all_images_and_is_disposable(self):
        source = job("wedding")
        ordered(source, 'test "$RUNNER_ENVIRONMENT" = github-hosted',
                'sudo rm -rf -- "$directory"', 'docker compose --parallel 2 build postgres redis-queue minio',
                'docker compose --parallel 2 build frontend worker', 'docker builder prune --all --force',
                "06 · Service integration")
        self.assertNotIn("docker system prune", source)
        self.assertNotIn('pnpm --dir "services/$service" build', source)
        ordered(source, "daemon_cpus=", "export FRONTEND_CPUS=1 CORE_CPUS=1 BACKEND_CPUS=1 WORKER_CPUS=1",
                'check-cpu-limits.py "$daemon_cpus"', "docker compose --parallel 2 build postgres")
        self.assertNotIn("wedding-storage-cache", source)
        self.assertIn('s["minio"]["image"] == s["storage-init"]["image"]', source)
        self.assertIn('s["worker"]["build"]["target"] == "worker"', source)
        self.assertIn("07 · Scan exact runtime and migration images", source)

    def test_wedding_migration_image_runs_nonroot_with_offline_engine(self):
        source = (ROOT / "apps/wedding/infra/deploy/migrate.Dockerfile").read_text()
        ordered(source, "pnpm install --frozen-lockfile --ignore-scripts",
                "install -m 0755", "COPY prisma ./prisma", "COPY --from=prepare /app /app",
                "PRISMA_SCHEMA_ENGINE_BINARY=/usr/local/bin/prisma-schema-engine HOME=/tmp",
                "USER 65532:65532", "RUN --network=none",
                'test "$(id -u)" = 65532', "test ! -w /app/node_modules",
                "test ! -w /usr/local/bin/prisma-schema-engine",
                "./node_modules/.bin/prisma migrate diff", "ENTRYPOINT",
                "./node_modules/.bin/prisma migrate deploy", "./node_modules/.bin/prisma migrate status")
        self.assertEqual(re.findall(r"(?m)^USER\s+(\S+)", source)[-1], "65532:65532")
        self.assertNotIn("chmod -R 777", source)
        self.assertIn("--entrypoint /app/node_modules/.bin/prisma", job("wedding"))

    def test_wedding_image_standard(self):
        root = ROOT / "apps/wedding"
        for service in ("auth", "order", "invitation", "media"):
            directory = root / "services" / (service + "-service")
            self.assertIn("'@prisma/config>effect': 3.22.5", (directory / "pnpm-workspace.yaml").read_text())
            lock = (directory / "pnpm-lock.yaml").read_text()
            self.assertIn("effect@3.22.5", lock)
            self.assertNotIn("effect@3.20.0", lock)
            self.assertIn("pnpm-workspace.yaml", (directory / "Dockerfile").read_text())
        for service in ("auth-service", "order-service", "invitation-service", "web-frontend"):
            source = (root / "services" / service / "Dockerfile").read_text()
            self.assertIn("FROM cgr.dev/chainguard/glibc-dynamic@sha256:", source)
            self.assertIn("USER 65532:65532", source)
        for service in ("backend", "media-service"):
            source = (root / "services" / service / "Dockerfile").read_text()
            self.assertIn("ffmpeg-7", source)
            self.assertIn("libx264", source)
            self.assertIn("ffprobe", source)
        self.assertIn("FROM postgres:16.16-alpine3.24@sha256:", (root / "infra/postgres/Dockerfile").read_text())
        self.assertIn("FROM redis:7.4.12-alpine@sha256:", (root / "infra/redis/Dockerfile").read_text())
        minio = (root / "infra/minio/Dockerfile").read_text().splitlines()
        cash = (ROOT / "apps/cash/infra/minio.Dockerfile").read_text().splitlines()
        booking = (ROOT / "apps/booking/infra/minio.Dockerfile").read_text().splitlines()
        pins = [next(line for line in lines if line.startswith("FROM ")) for lines in (minio, cash, booking)]
        self.assertEqual(len(set(pins)), 1)
        self.assertFalse((root / "infra/minio/Dockerfile.mc").exists())

    def test_core_ci_has_no_extended_steps(self):
        for product in GATES[:-1]:
            self.assertNotRegex(job(product), r"(?im)^      - name:.*(?:extended|E2E|Playwright|backup and restore drill)")
        for product in ("order", "booking"):
            self.assertIn('CI_RUN_E2E: "false"', job(product))
            self.assertNotIn("--ci-phase e2e", job(product))

    def test_order_collects_tail_failures_without_passing_them(self):
        source = job("order")
        self.assertEqual(source.count("!cancelled() && steps.integration.outcome == 'success'"), 1)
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
                env = dict(os.environ, GITHUB_ACTIONS="true", RUNNER_ENVIRONMENT="github-hosted",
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
                env = dict(os.environ, GITHUB_ACTIONS="true", RUNNER_ENVIRONMENT="github-hosted",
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
        ordered(operator, "apk add --no-cache nodejs-24 npm libssl3 libcrypto3",
                "test -s /usr/lib/libssl.so.3", "test -s /usr/lib/libcrypto.so.3",
                "npm ci", "schema-engine-*openssl-3.0.x",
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
        self.assertNotIn("apk add --no-cache nodejs-24 npm openssl ", operator)
        self.assertIn("!cancelled() && (steps.build.outcome == 'success' || steps.build.outcome == 'failure')", job("cash"))
        build = (ROOT / "apps/cash/infra/build.sh").read_text()
        ordered(build, "for target in operator runtime", "if ! docker build",
                "failed=1", 'exit "$failed"')
        self.assertIn("RUNNER_ENVIRONMENT:-", build)
        security = (ROOT / "apps/cash/infra/security.sh").read_text()
        ordered(security, "Missing tested local image", "failed=1", "--severity HIGH,CRITICAL --exit-code 1", 'exit "$failed"')

    def test_postgres_17_security_candidate(self):
        for product in ("cash", "booking"):
            root = ROOT / "apps" / product
            source = (root / "infra/postgres.Dockerfile").read_text()
            ordered(source, "FROM postgres:17.12-alpine3.24@sha256:",
                    "apk upgrade --no-cache", "rm -f /usr/local/bin/gosu",
                    "COPY --chmod=0555 init-db.sh /docker-entrypoint-initdb.d/01-roles.sh",
                    "USER 70:70", "RUN --network=none", "postgres (PostgreSQL) 17.12")
            self.assertIn("17.12-alpine-20261209", (root / "docker-compose.yml").read_text())
        self.assertIn("17.12-alpine-20261209", (ROOT / "apps/cash/infra/build-dependencies.sh").read_text())
        self.assertIn("grep -Ex '170012'", job("cash"))

    def test_shared_scanner_contract(self):
        root = ROOT / "infra/scanner"
        scanner = (root / "docker-compose.yml").read_text()
        self.assertIn("name: shared", scanner)
        self.assertIn("image: shared-scanner:20261209-shared1", scanner)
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
        self.assertIn("infra/scanner/probe.mjs", job("wedding"))
        for product in ("booking", "order"):
            self.assertIn("infra/scanner/probe.mjs", (ROOT / f"apps/{product}/infra/verify-release.sh").read_text())

    def test_canonical_docker_resource_names(self):
        expected = {
            "shared": ({"scanner"}, {"scanner", "scanner_updates"}, {"scanner_signatures"}),
            "landing": ({"frontend"}, {"proxy"}, set()),
            "wedding": ({"frontend", "worker", "postgres", "redis-queue", "minio", "storage-init"},
                        {"database", "queue", "media_storage", "smtp_egress", "proxy", "shared_scanner"},
                        {"postgres_data", "redis_queue_data", "minio_data"}),
            "order": ({"frontend", "postgres", "minio", "postgres-init", "storage-init", "migrate"},
                      {"private", "front", "shared_scanner"}, {"postgres_data", "minio_data"}),
            "booking": ({"frontend", "postgres", "minio", "storage-init", "migrate"},
                        {"private", "front", "shared_scanner"}, {"postgres_data", "minio_data"}),
            "cash": ({"frontend", "postgres", "minio", "storage-init"},
                     {"private", "front", "shared_scanner"}, {"postgres_data", "minio_data"}),
        }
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
            if project in {"wedding", "order", "booking", "cash"}:
                self.assertIn("CLAMAV_HOST: shared-scanner", source)
                self.assertIn('CLAMAV_PORT: "3310"', source)
        cash_runtime = (ROOT / "apps/cash/docker-compose.runtime.yml").read_text()
        self.assertIn("container_name: ${COMPOSE_PROJECT_NAME:-cash}-migrate", cash_runtime)
        containers.add("cash-migrate")
        self.assertEqual(len(containers), 24)
        self.assertEqual(len(networks), 13)
        self.assertEqual(len(volumes), 10)
        self.assertTrue(all(re.fullmatch(r"[a-z][a-z0-9_]*", name) for name in networks | volumes))

    def test_final_gate(self):
        gate = job("verification")
        program = textwrap.dedent(gate.split("python3 - <<'PY'\n", 1)[1].split("\n          PY", 1)[0])
        for product in (*GATES, "all"):
            selected = {p: str(product in (p, "all")).lower() for p in GATES}
            selected["operations_result"] = "success" if selected["operations"] == "true" else "skipped"
            required = {p: selected[p] == "true" for p in GATES[:-1]}
            results = {k: {"result": "success" if enabled else "skipped"} for k, enabled in required.items()}
            results["scope"] = {"result": "success", "outputs": selected}
            with tempfile.TemporaryDirectory() as directory:
                env = dict(os.environ, GITHUB_STEP_SUMMARY=str(Path(directory) / "summary"))
                def run(data):
                    return subprocess.run([sys.executable, "-c", program],
                        env=dict(env, JOB_RESULTS=json.dumps(data)), capture_output=True).returncode
                self.assertEqual(run(results), 0, product)
                self.assertNotEqual(run(dict(results, scope={'result': 'failure', 'outputs': selected})), 0)
                wrong = dict(selected, operations_result='failure')
                self.assertNotEqual(run(dict(results, scope={'result': 'success', 'outputs': wrong})), 0)
                for key, enabled in required.items():
                    if enabled:
                        for state in ("failure", "skipped", "cancelled"):
                            altered = dict(results, **{key: {"result": state}})
                            self.assertNotEqual(run(altered), 0, (product, key, state))


if __name__ == "__main__":
    unittest.main()
