"""Read a single database provisioning value from resolved Compose JSON."""
import json
import sys
from urllib.parse import unquote, urlsplit

DOMAINS = ("auth", "order", "invitation", "media")


def value(services, domain, field):
    if domain not in DOMAINS or field not in ("USER", "NAME", "PASSWORD", "runtime"):
        raise ValueError("Invalid database configuration request")
    postgres = services["postgres"]["environment"]
    if field != "runtime":
        return postgres[domain.upper() + "_DB_" + field]

    # Auth can be deployed separately or as part of the consolidated backend.
    if domain == "auth" and "core" in services:
        service, key = "core", "DATABASE_URL"
    else:
        service, key = "backend", domain.upper() + "_DATABASE_URL"
    runtime_url = services[service]["environment"][key]
    parsed = urlsplit(runtime_url)
    password = unquote(parsed.password or "")
    if (
        parsed.scheme not in ("postgres", "postgresql")
        or unquote(parsed.username or "") != domain + "_runtime"
        or unquote(parsed.path.lstrip("/")) != postgres[domain.upper() + "_DB_NAME"]
        or not password
    ):
        raise ValueError("Invalid runtime database URL")
    if domain == "media":
        worker_url = services["worker"]["environment"]["DATABASE_URL"]
        if worker_url != runtime_url:
            raise ValueError("Media API and worker database URLs differ")
    return password


def main():
    try:
        domain, field = sys.argv[1:]
        print(value(json.load(sys.stdin)["services"], domain, field))
    except (KeyError, ValueError, TypeError, AttributeError):
        # Do not include configuration values or URLs in diagnostics.
        sys.exit("Database configuration is missing or inconsistent; check Compose runtime mappings.")


if __name__ == "__main__":
    main()
