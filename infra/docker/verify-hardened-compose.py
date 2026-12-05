#!/usr/bin/env python3
"""Verify actual product Compose overlays on a disposable CI Docker daemon."""
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
PG_SOURCE = "dhi.io/postgres:17.12-alpine3.23@sha256:d07e85f063b584d7e1e53c5c7ba62686a25055e95fec88709b6798a90d7b3420"
PG_TAG = "mumix-postgres:17.12-alpine3.23-dhi-d07e85f0"
SILO = "docker.io/pgsty/silo:RELEASE.2026-11-12T00-00-00Z@sha256:c20d112390b9a9ce8c11b8af95ad35bcaa62f4759663c09c936cd8d2b511f329"
PRODUCTS = ("wedding", "cash", "order", "booking")
ROLES = {"cash": ("migrator", "control", "tenant", "public"),
         "order": ("migrator", "control", "tenant"), "booking": ("migrator", "runtime")}


def run(args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def capture(args, **kwargs):
    return run(args, stdout=subprocess.PIPE, text=True, **kwargs).stdout.strip()


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def fixture_env(product, project):
    # Only synthetic secrets. Do not inherit application configuration.
    values = {"COMPOSE_PROJECT_NAME": project, "COMPOSE_DISABLE_ENV_FILE": "1",
              "APP_ORIGIN": "http://127.0.0.1:3000", "APP_PORT": "3151",
              "APP_IMAGE": "fixture-runtime:local", "OPERATOR_IMAGE": "fixture-operator:local",
              "BOOKING_REVISION": "a"*40, "BOOKING_DB_NAME": "booking_fixture",
              "MINIO_ROOT_USER": "fixture-root", "MINIO_APP_USER": "fixture-app",
              "STORAGE_ACCESS_KEY": "fixture-app", "STORAGE_BUCKET": "fixture-bucket"}
    for key in ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD",
                "PUBLIC_PASSWORD", "RUNTIME_PASSWORD", "MINIO_ROOT_PASSWORD", "MINIO_APP_PASSWORD",
                "STORAGE_SECRET_KEY", "STORAGE_PASSWORD", "BOOKING_TOKEN_SECRET", "RATE_KEY",
                "AUTH_REDIS_PASSWORD", "INVITATION_REDIS_PASSWORD", "MEDIA_REDIS_PASSWORD",
                "ORDER_STATUS_SYNC_TOKEN", "MEDIA_DELIVERY_TOKEN"):
        values[key] = secrets.token_hex(32)
    if product == "order":
        # Order requires at least 16 characters in its runtime storage key.
        values["STORAGE_ACCESS_KEY"] = "fixture-order-" + secrets.token_hex(8)
    for domain in ("AUTH", "ORDER", "INVITATION", "MEDIA"):
        values[domain + "_DB_USER"] = domain.lower() + "_owner"
        values[domain + "_DB_NAME"] = domain.lower() + "_db"
        values[domain + "_DB_PASSWORD"] = secrets.token_hex(32)
        values[domain + "_DB_RUNTIME_PASSWORD"] = secrets.token_hex(32)
    for resource in ("APP", "DB", "STORAGE", "SCANNER", "ORDER_APP", "ORDER_DB", "ORDER_STORAGE"):
        values[resource + "_CPUS"] = "0.5"
        values[resource + "_MEMORY"] = "512m"
    # Retain only process-level settings needed to invoke Docker.
    allowed = {"PATH", "HOME", "DOCKER_CONFIG", "DOCKER_HOST", "DOCKER_CONTEXT",
               "LANG", "LC_ALL", "TMPDIR", "XDG_RUNTIME_DIR"}
    return {**{k: v for k, v in os.environ.items() if k in allowed}, **values}


def validate_model(model, product, project):
    pg, s3 = (model["services"][x] for x in ("postgres", "minio"))
    require(model["name"] == project, "Unexpected Compose project")
    require(pg["image"] == PG_TAG and pg["pull_policy"] == "never", "Wrong PostgreSQL image/pull policy")
    require(pg["environment"]["PGDATA"] == "/var/lib/postgresql/17/data", "Wrong PGDATA")
    require(s3["image"] == SILO, "Wrong S3 image")
    init = model["services"]["minio-init" if product == "wedding" else "storage-init"]
    require(init["image"] == SILO and "build" not in init, "Wrong storage client")
    for service, destination, name in ((pg, "/var/lib/postgresql", project + "_postgres17_dhi"),
                                       (s3, "/data", project + "_silo")):
        mounts = [m for m in service["volumes"] if m["type"] == "volume"]
        require(len(mounts) == 1 and mounts[0]["target"] == destination, "Unexpected persistent mounts")
        volume = model["volumes"][mounts[0]["source"]]
        require(volume.get("external") is True and volume["name"] == name, "Target volume must be external and isolated")
    require(all(m["target"] != "/var/lib/postgresql/data" for m in pg["volumes"]), "Legacy PGDATA mount still active")


def verify(product, application=False):
    project = "mumix-hardened-" + product + "-" + secrets.token_hex(5)
    directory = ROOT / "apps" / product
    env = fixture_env(product, project)
    env["COMPOSE_PARALLEL_LIMIT"] = "2"
    if product == "wedding":
        cpus = int(capture(["docker", "info", "--format", "{{.NCPU}}"]))
        require(cpus >= 1, "Invalid Docker CPU capacity")
        env.update(BACKEND_CPUS=str(min(3, cpus)), WORKER_CPUS=str(min(2, cpus)),
                   CORE_CPUS=str(min(1.5, cpus)), FRONTEND_CPUS=str(min(1.5, cpus)))
    revision = capture(["git", "rev-parse", "HEAD"], cwd=ROOT)
    if application:
        env.update(APP_IMAGE="mumix-cash-runtime:" + revision,
                   OPERATOR_IMAGE="mumix-cash-operator:" + revision,
                   ORDER_REVISION=revision, BOOKING_REVISION=revision,
                   APP_CPUS="2", APP_MEMORY="1g", SCANNER_CPUS="1", SCANNER_MEMORY="2g",
                   ORDER_APP_CPUS="2", ORDER_APP_MEMORY="1g")
    files = ["docker-compose.yml"]
    if product == "cash":
        files.append("docker-compose.runtime.yml")
    if product != "wedding":
        files.append("docker-compose.prod.yml")
    files.append("docker-compose.hardened.yml")
    base = ["docker", "compose", "--env-file", "/dev/null", "-p", project]
    for f in files:
        base += ["-f", f]
    base += ["--profile", "provision", "--profile", "operator"]

    def dc(*args, output=False):
        return (capture if output else run)(base + list(args), cwd=directory, env=env)

    model = json.loads(dc("config", "--format", "json", output=True))
    validate_model(model, product, project)
    owned = []
    try:
        # Test-only explicit volume allocation. Production must restore/clone
        # these volumes first, never create them implicitly.
        for suffix in ("_postgres17_dhi", "_silo"):
            name = project + suffix
            require(not capture(["docker", "volume", "ls", "-q", "--filter", "name=^" + name + "$"]), "Existing fixture volume")
            run(["docker", "volume", "create", "--label", "mumix.fixture=" + project, name])
            owned.append(name)
        dc("up", "-d", "--wait", "--wait-timeout", "180", "--no-build", "--no-deps", "postgres", "minio")
        db = "postgres" if product == "wedding" else env["BOOKING_DB_NAME"] if product == "booking" else product
        admin = "wedding_admin" if product == "wedding" else "postgres"
        def query(sql):
            return dc("exec", "-T", "postgres", "sh", "-ec",
                      'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -XAt -h 127.0.0.1 -v ON_ERROR_STOP=1 "$@"',
                      "sh", "-U", admin, "-d", db, "-c", sql, output=True)
        require(query("SHOW server_version_num") == "170012", "Wrong server version")
        require(query("SHOW data_directory") == "/var/lib/postgresql/17/data", "Wrong data directory")
        if product == "wedding":
            # Real provisioning helper reads the same merged Compose config.
            for domain in ("auth", "order", "invitation", "media"):
                provision_env = {**env, "COMPOSE_FILE": ":".join(files)}
                run(["bash", "infra/deploy/database-access.sh", "init", domain], cwd=directory, env=provision_env)
        else:
            # DHI may not execute the official image's init hook. Explicitly
            # provision only an empty fixture, never overwrite existing roles.
            # A partial bootstrap is a hard error, not a reason to reset data.
            names = [product + "_" + role for role in ROLES[product]]
            count = int(query("SELECT count(*) FROM pg_roles WHERE rolname IN (" +
                              ",".join("'" + name + "'" for name in names) + ")"))
            require(count in (0, len(names)), "Partial database role bootstrap")
            if count == 0:
                require(query("SELECT count(*) FROM pg_tables WHERE schemaname='public'") == "0",
                        "Refusing to bootstrap non-empty database")
                dc("exec", "-T", "postgres", "sh", "-ec",
                   'export POSTGRES_USER="${POSTGRES_USER:-postgres}"; exec /bin/sh /docker-entrypoint-initdb.d/01-roles.sh')
            for role in ROLES[product]:
                require(query("SELECT count(*) FROM pg_roles WHERE rolname='" + product + "_" + role +
                              "' AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls") == "1", "Missing restricted login role")
            require(query("SELECT count(*) FROM pg_hba_file_rules WHERE error IS NOT NULL OR (type LIKE 'host%' AND auth_method NOT IN ('scram-sha-256','reject'))") == "0", "Unexpected host authentication rules")
        dc("run", "--rm", "-T", "--no-deps", "minio-init" if product == "wedding" else "storage-init")
        print(product + ": real merged Compose, external volume isolation, PostgreSQL 17 bootstrap and SILO provisioning passed", flush=True)
        if application:
            verify_application(product, directory, env, files, model, dc, revision)
    except Exception:
        # Synthetic disposable stack only. Capture diagnostics before teardown;
        # never print the resolved Compose environment or raw inspect output.
        for service in ("postgres", "minio", "frontend", "core", "backend", "worker", "redis-app", "redis-queue", "scanner"):
            if service not in model["services"]:
                continue
            try:
                print(product + " " + service + " logs:", flush=True)
                dc("logs", "--tail", "100", service)
                cid = dc("ps", "-aq", service, output=True)
                if cid:
                    print(capture(["docker", "inspect", "--format", "{{json .State.Health}}", cid]), flush=True)
            except subprocess.CalledProcessError:
                print("Diagnostic collection failed for " + service, file=sys.stderr)
        raise
    finally:
        try:
            dc("down", "--remove-orphans")
        finally:
            for name in owned:
                run(["docker", "volume", "rm", name])


def verify_application(product, directory, env, files, model, dc, revision):
    """Run actual product images against the verified hardened fixture."""
    migration_images = []
    if product == "wedding":
        dc("build", "frontend", "core", "backend", "redis-app")
        # Same cache reclamation as the existing Wedding full-stack job.
        # This script requires a fresh, explicitly disposable CI daemon.
        run(["docker", "builder", "prune", "--all", "--force"])
        run(["df", "-h", "/"])
        run(["docker", "system", "df"])
        dc("up", "-d", "--wait", "--no-build", "--no-deps", "redis-app", "redis-queue")
        provision_env = {**env, "COMPOSE_FILE": ":".join(files)}
        for domain in ("auth", "order", "invitation", "media"):
            image = "mumix-hardened-wedding-migrate-" + domain + ":" + revision
            run(["docker", "build", "-f", "infra/deploy/migrate.Dockerfile", "-t", image,
                 "services/" + domain + "-service"], cwd=directory, env=env)
            migration_images.append(image)
            def provision(mode):
                return capture(["bash", "infra/deploy/database-access.sh", mode, domain],
                               cwd=directory, env=provision_env)
            url = provision("migration-url")
            # Supply the synthetic URL via inherited environment, not CLI arguments.
            run(["docker", "run", "--rm", "--network", "wedding-database", "-e",
                 "DATABASE_URL", image], env={**env, "DATABASE_URL": url})
            run(["docker", "run", "--rm", "--network", "wedding-database", "-e",
                 "DATABASE_URL", image], env={**env, "DATABASE_URL": url})
            provision("verify-exact")
            provision("provision")
            # Retain the built images for the final security scan but release
            # intermediate build layers before the next migration build.
            run(["docker", "builder", "prune", "--all", "--force"])
            run(["df", "-h", "/"])
        dc("up", "-d", "--wait", "--wait-timeout", "240", "--no-build", "--no-deps",
           "core", "backend", "worker")
        dc("up", "-d", "--wait", "--wait-timeout", "240", "--no-build", "--no-deps", "frontend")
        health = "/health"
    else:
        if product == "cash":
            run(["bash", "infra/build.sh"], cwd=directory, env=env)
        else:
            targets = ["frontend", "migrate"]
            if product == "booking":
                targets.append("scanner")
            dc("build", *targets)
        for _ in range(2):
            dc("run", "--rm", "-T", "--no-deps", "migrate")
        if product in ("cash", "booking"):
            dc("up", "-d", "--wait", "--wait-timeout", "240", "--no-build", "--no-deps", "scanner")
        dc("up", "-d", "--wait", "--wait-timeout", "240", "--no-build", "--no-deps", "frontend")
        health = "/api/health" if product == "booking" else "/api/health/ready"
    # Run a genuine HTTP request from the frontend container. Health endpoints
    # exercise database/storage permissions and scanner where applicable.
    dc("exec", "-T", "frontend", "node", "-e",
       "fetch('http://127.0.0.1:3000" + health + "').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))")
    # Scan the exact complete image inventory, including provisioning/migration.
    images = sorted({service["image"] for service in model["services"].values()} | set(migration_images))
    run(["bash", str(ROOT / ".github/scripts/scan-images.sh"), *images], cwd=ROOT)
    print(product + ": hardened application migrations, runtime readiness and image security passed", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--product", choices=PRODUCTS)
    parser.add_argument("--application", action="store_true")
    args = parser.parse_args()
    require(not args.application or args.product, "Application verification requires one product per runner")
    require(os.environ.get("MUMIX_DISPOSABLE") == "1", "Disposable runner required")
    require(not capture(["docker", "ps", "-aq"]), "Expected a fresh Docker daemon")
    run(["docker", "pull", PG_SOURCE])
    run(["docker", "tag", PG_SOURCE, PG_TAG])
    run(["docker", "pull", SILO])
    # Wedding's canonical network names are not project-scoped.
    require(not capture(["docker", "network", "ls", "-q", "--filter", "name=^wedding-database$"]),
            "Existing Wedding database network")
    if args.application:
        require(not capture(["docker", "network", "ls", "-q", "--filter", "name=^proxy$"]), "Existing proxy network")
        run(["docker", "network", "create", "proxy"])
    failed = []
    for product in ((args.product,) if args.product else PRODUCTS):
        try:
            verify(product, application=args.application)
        except (RuntimeError, subprocess.CalledProcessError, ValueError, KeyError) as exc:
            failed.append(product)
            print(f"{product}: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
    if args.application:
        run(["docker", "network", "rm", "proxy"])
    require(not failed, "Hardened Compose failed for: " + ", ".join(failed))


if __name__ == "__main__":
    main()
