"""Read-only product tree and Compose parity at the audited source SHAs."""
import argparse
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[2]
BASELINES = {
    "landing": "f1f8d420fa46bc7018f338bd102253097f54ecce",
    "wedding": "9958a5e890db5eb707d55345c11b1796cd5afc53",
    "cash": "390f8b5644083a755179c7b19cff07d22a7f812f",
}
ALLOWED = {
    "landing": {"Dockerfile", "README.md", "package-lock.json"},
    "wedding": {
        "infra/deploy/build-images.sh", "infra/deploy/build-images.test.sh",
        "infra/deploy/database-access.sh", "infra/deploy/migrate.Dockerfile", "infra/deploy/vps.sh",
        "infra/security/scan.sh", "infra/security/scan.test.sh",
        *(f"services/{service}/Dockerfile" for service in
          ("auth-service", "backend", "invitation-service", "media-service", "order-service", "web-frontend")),
    },
    "cash": {"infra/ops.py", "tests/ops/drill.sh"},
}
PRODUCTION_VOLUMES = {
    "landing": set(),
    "wedding": {"wedding_postgres-data", "wedding_auth-redis-data", "wedding_redis-data", "wedding_minio-data"},
    "cash": {"cash_postgres", "cash_objects", "cash_signatures"},
}
PRODUCTION_FRONTENDS = {"landing": "mumix-frontend", "wedding": "wedding-frontend", "cash": "cash-frontend"}
MIGRATION_COUNTS = {"landing": 0, "wedding": 24, "cash": 10}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def entries(tree):
    result = {}
    for entry in git("ls-tree", "-r", "-z", tree).split(b"\0"):
        if entry:
            metadata, path = entry.split(b"\t", 1)
            result[os.fsdecode(path)] = metadata.split(b" ")
    return result


def check_tree(product, source, target):
    before, after = entries(source), entries(target)
    changed = {path for path in before.keys() | after.keys() if before.get(path) != after.get(path)}
    require(changed <= ALLOWED[product], f"{product} unexpected changes: {sorted(changed - ALLOWED[product])}")
    for path in changed:
        if product == "landing" and path == "package-lock.json":
            require(path not in before and after[path][0:2] == [b"100644", b"blob"], "Unexpected Landing lockfile mode")
        else:
            require(path in before and path in after and before[path][:2] == after[path][:2],
                    f"{product} changed file mode or membership: {path}")
    before_migrations = {path: item for path, item in before.items() if path.endswith("/migration.sql")}
    after_migrations = {path: item for path, item in after.items() if path.endswith("/migration.sql")}
    require(before_migrations == after_migrations and len(before_migrations) == MIGRATION_COUNTS[product],
            f"{product} migration inventory differs")
    print(f"{product}: {len(before) - len(changed & before.keys())} original entries identical, "
          f"{len(changed)} approved infrastructure paths, {len(before_migrations)} identical SQL migrations")


def extract(tree, directory):
    directory.mkdir()
    with tarfile.open(fileobj=io.BytesIO(git("archive", tree))) as archive:
        archive.extractall(directory, filter="data")


def fixtures(product, directory):
    if product == "landing":
        return {"default": ["--env-file", os.devnull]}
    if product == "wedding":
        base = ["--env-file", str(directory / ".env.example")]
        return {"default": base, "provision": base + ["--profile", "provision"]}

    # One synthetic ENV is used for both committed trees of each configuration mode.
    env_file = directory.parent / "cash-fixture.env"
    settings = {
        key: f"phase5_{key.lower()}" for key in
        ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD", "PUBLIC_PASSWORD",
         "MINIO_ROOT_USER", "MINIO_ROOT_PASSWORD", "STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY", "RATE_KEY")
    }
    settings.update(APP_ORIGIN="https://cash.mumix.biz.id", STORAGE_BUCKET="cash-private", APP_PORT="3130",
                    PG_PORT="55432", S3_PORT="59000", PROXY_NETWORK="proxy", APP_IMAGE="cash-fixture-runtime:audit",
                    OPERATOR_IMAGE="cash-fixture-operator:audit")
    for service in ("DB", "STORAGE", "SCANNER", "APP"):
        settings.update({service + "_CPUS": "1", service + "_MEMORY": "256m"})
    env_file.write_text("".join(f"{key}={value}\n" for key, value in settings.items()))
    base = ["--env-file", str(env_file), "-f", "docker-compose.yml"]
    production = base + ["-f", "docker-compose.prod.yml", "--profile", "operator"]
    return {"dev": base + ["-p", "cash-dev", "-f", "docker-compose.dev.yml"], "prod": production,
            "proxy": production + ["-f", "docker-compose.proxy.yml"]}


def compose(directory, args):
    env = {key: os.environ[key] for key in ("PATH", "HOME", "DOCKER_CONFIG") if key in os.environ}
    command = ["docker", "compose", *args, "config", "--format", "json"]
    result = subprocess.check_output(command, cwd=directory, env=env, text=True)
    return json.loads(result.replace(str(directory), "<product-root>"))


def check_networks(production):
    network_sets = {}
    volume_sets = {}
    for product, config in production.items():
        network_sets[product] = {network["name"] for network in config["networks"].values()}
        volume_sets[product] = {volume["name"] for volume in config.get("volumes", {}).values()}
        require(volume_sets[product] == PRODUCTION_VOLUMES[product], f"{product} unexpected production volume names")
        require(config["networks"]["proxy"].get("external") is True, f"{product} proxy is not external")
        attached = {service for service, spec in config["services"].items() if "proxy" in spec.get("networks", {})}
        require(attached == {"frontend"}, f"{product} unexpected service on shared proxy: {sorted(attached)}")
        require(config["services"]["frontend"]["container_name"] == PRODUCTION_FRONTENDS[product],
                f"{product} unexpected ingress frontend name")
    for left, right in (("landing", "wedding"), ("landing", "cash"), ("wedding", "cash")):
        require(network_sets[left] & network_sets[right] == {"proxy"}, f"{left}/{right}: unexpected shared networks")
        require(not volume_sets[left] & volume_sets[right], f"{left}/{right}: unexpected shared volumes")
    print("Production Compose: only frontend services share proxy; all persistent volume names are disjoint")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", nargs="?", default="HEAD")
    args = parser.parse_args()
    commit = git("rev-parse", "--verify", "--end-of-options", f"{args.candidate}^{{commit}}").decode().strip()
    print(f"Candidate {commit}")
    production = {}
    with tempfile.TemporaryDirectory(prefix="mumix-regression-") as scratch:
        for product, source in BASELINES.items():
            git("merge-base", "--is-ancestor", source, commit)
            target = f"{commit}:apps/{product}"
            check_tree(product, source, target)
            old, new = (Path(scratch) / f"{product}-{revision}" for revision in ("baseline", "candidate"))
            extract(source, old)
            extract(target, new)
            for variant, options in fixtures(product, old).items():
                before = compose(old, options)
                after = compose(new, [str(new / ".env.example") if argument == str(old / ".env.example") else argument
                                      for argument in options])
                require(before == after, f"{product} {variant}: effective Compose differs")
                if variant == {"landing": "default", "wedding": "provision", "cash": "proxy"}[product]:
                    production[product] = after
                print(f"{product} {variant}: effective Compose identical after checkout path normalization")
    check_networks(production)


if __name__ == "__main__":
    main()
