"""Read-only production identity and migration consistency checks."""
import json
import subprocess
import sys
from pathlib import Path


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True)


def check_identity(config, volumes, containers, mode):
    project = config["name"]
    expected = config["volumes"]["postgres_data"]["name"]
    if project != "wedding" or expected != "wedding_postgres_data":
        raise ValueError("Unexpected Wedding project or PostgreSQL volume.")
    if mode == "update" and expected not in volumes:
        raise ValueError("Production PostgreSQL volume missing; update cannot initialize it.")
    legacy = {v for v in volumes if v.startswith(("wedding_", "mumix-wedding_"))
              and v.endswith(("_postgres-data", "_auth-db-data", "_order-db-data",
                              "_invitation-db-data", "_media-db-data")) and v != expected}
    if legacy and expected not in volumes:
        raise ValueError("Legacy Wedding data found; refusing to create a replacement volume.")
    if legacy:
        print("Warning: alternate Wedding volumes exist; verify original data before cleanup.",
              file=sys.stderr)
    # The clean-install naming boundary must never hide an old persistent volume.
    old_names = {
        "wedding_postgres-data": "wedding_postgres_data",
        "wedding_auth-redis-data": "wedding_redis_app_data",
        "wedding_redis-data": "wedding_redis_queue_data",
        "wedding_minio-data": "wedding_minio_data",
        "wedding_auth_redis_data": "wedding_redis_app_data",
        "wedding_redis_data": "wedding_redis_queue_data",
    }
    if any(old in volumes and new not in volumes for old, new in old_names.items()):
        raise ValueError("Legacy Wedding data found; refusing to create replacement storage.")
    # A MinIO distribution/UID change must not open an existing production volume.
    # Apply before build/downtime, including when the old container was removed.
    minio_volume = config["volumes"].get("minio_data", {}).get("name")
    if minio_volume and minio_volume in volumes:
        wanted = config["services"]["minio"]["image"]
        old = [c for c in containers if (c["Config"].get("Labels") or {}).get("com.docker.compose.project") == project
               and (c["Config"].get("Labels") or {}).get("com.docker.compose.service") == "minio"]
        if len(old) != 1 or old[0]["Config"].get("Image") != wanted:
            raise ValueError("Perubahan image MinIO Wedding memerlukan backup, restore dan cutover terverifikasi; volume lama tidak disentuh.")
    allowed = {"frontend", "core", "backend", "worker", "postgres", "redis-app",
               "redis-queue", "minio", "storage-init", "media"}
    for container in containers:
        labels = container["Config"].get("Labels") or {}
        owner = labels.get("com.docker.compose.project")
        service = labels.get("com.docker.compose.service")
        name = container["Name"].lstrip("/")
        if name == "wedding-postgres" or (owner == project and service == "postgres"):
            mounts = [m for m in container.get("Mounts", [])
                      if m["Destination"] == "/var/lib/postgresql/data"]
            if owner != project or len(mounts) != 1 or mounts[0].get("Name") != expected:
                raise ValueError("Existing PostgreSQL container uses unexpected storage.")
        if not container["State"]["Running"]:
            continue
        if owner == "mumix-wedding" or (owner == project and service not in allowed):
            raise ValueError("Conflicting running Wedding container: " + name)
        for network, endpoint in container["NetworkSettings"]["Networks"].items():
            aliases = set(endpoint.get("Aliases") or []) | {name}
            if network == "proxy":
                conflict = aliases & {"wedding-frontend"}
                legitimate = owner == project and service == "frontend" and name == "wedding-frontend"
            elif network == "wedding_smtp_egress":
                if owner != project or service not in {"core", "frontend"} or name != project + "-" + service:
                    raise ValueError("Unexpected container on the Wedding SMTP network.")
                continue
            elif network in {"wedding_internal", "wedding_database", "wedding_app_cache", "wedding_queue", "wedding_media_storage"}:
                conflict = aliases & {"frontend", "core", "backend", "postgres", "auth-service",
                                      "order-service", "invitation-service", "media-service", "media",
                                      "redis-app", "redis-queue", "minio",
                                      "wedding-core", "wedding-backend", "wedding-postgres",
                                      "wedding-redis-app", "wedding-redis-queue", "wedding-minio"}
                legitimate = owner == project and service in allowed and name == project + "-" + service
            else:
                continue
            if conflict and not legitimate:
                raise ValueError("Conflicting network alias: " + name)


def check_baseline(before):
    if before["auth"]["counts"]["admins"] < 1:
        raise ValueError("No active administrator in existing production database.")
    if not before["order"]["themes"] or not before["invitation"]["themes"]:
        raise ValueError("Existing theme tables are empty; verify production database identity.")


def check_snapshots(before, after):
    check_baseline(before)
    for domain, previous in before.items():
        current = after[domain]
        if previous["counts"] != current["counts"]:
            raise ValueError("Migration changed protected business row counts: " + domain)
        for key, row in previous.get("themes", {}).items():
            if current.get("themes", {}).get(key) != row:
                raise ValueError("Migration changed existing theme settings: " + domain + "/" + key)
    prices = after["invitation"]["themes"]
    statuses = after["order"]["themes"]
    if not prices or prices.keys() != statuses.keys():
        raise ValueError("Theme registration differs across databases.")
    for key in statuses.keys() - before["order"]["themes"].keys():
        if statuses[key]["active"] is not False:
            raise ValueError("New theme must start inactive: " + key)


def load(directory):
    return {domain: json.loads((Path(directory) / (domain + ".json")).read_text())
            for domain in ("auth", "order", "invitation", "media")}


def main():
    if sys.argv[1] == "identity":
        config = json.load(sys.stdin)
        volumes = set(docker("volume", "ls", "--format", "{{.Name}}").splitlines())
        ids = docker("ps", "-aq").split()
        containers = json.loads(docker("inspect", *ids)) if ids else []
        check_identity(config, volumes, containers, sys.argv[2])
    elif sys.argv[1] == "baseline":
        check_baseline(load(sys.argv[2]))
    elif sys.argv[1] == "compare":
        check_snapshots(load(sys.argv[2]), load(sys.argv[3]))
    else:
        raise ValueError("Unknown deployment guard operation.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as exc:
        # Never print Compose configuration or raw Docker inspection data.
        print(str(exc) if isinstance(exc, ValueError) and not isinstance(exc, json.JSONDecodeError)
              else "Production identity or snapshot verification failed.", file=sys.stderr)
        sys.exit(1)
