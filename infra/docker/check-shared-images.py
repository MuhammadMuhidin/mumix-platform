"""Reject accidental divergence of compatible base images and scanner topology."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]

def read(path):
    return (ROOT / path).read_text()

def one(path, pattern):
    refs = set(re.findall(pattern, read(path), re.MULTILINE))
    if len(refs) != 1:
        raise SystemExit(f"{path}: expected exactly one canonical image for {pattern}, got {refs}")
    return refs.pop()

def same(paths, pattern):
    refs = {one(path, pattern) for path in paths}
    if len(refs) != 1:
        raise SystemExit(f"Compatible image references diverged: {paths}: {refs}")

def main():
    compose = [f"apps/{name}/docker-compose.yml" for name in ("cash", "booking")]
    same(compose, r"(?:[\w.-]+(?::\d+)?/)*postgres:(?:v)?17(?:[.-][\w.-]+)?@sha256:[0-9a-f]{64}")
    same(compose, r"(?:[\w.-]+(?::\d+)?/)*minio:[^\s]+@sha256:[0-9a-f]{64}")
    same([f"apps/{name}/Dockerfile" for name in ("cash", "booking")],
         r"cgr\.dev/chainguard/glibc-dynamic@sha256:[0-9a-f]{64}")
    same([f"apps/{name}/Dockerfile" for name in ("cash", "order")],
         r"cgr\.dev/chainguard/node:[\w.-]+@sha256:[0-9a-f]{64}")

    scanner = one("infra/scanner/docker-compose.yml", r"mumix-scanner:[\w.-]+")
    for name in ("cash", "booking", "order"):
        base = f"apps/{name}/docker-compose.yml"
        prod = read(f"apps/{name}/docker-compose.prod.yml")
        if one(base, r"mumix-scanner:[\w.-]+") != scanner:
            raise SystemExit(f"{name}: scanner image differs from canonical shared image")
        if "context: ../../infra/scanner" not in read(base):
            raise SystemExit(f"{name}: scanner build context differs")
        if "profiles: [local-scanner]" not in prod or "name: mumix-scanner" not in prod:
            raise SystemExit(f"{name}: production scanner network/profile missing")
    wedding = read("apps/wedding/docker-compose.yml")
    if "CLAMAV_HOST: mumix-scanner" not in wedding or "name: mumix-scanner" not in wedding:
        raise SystemExit("Wedding shared scanner connection missing")
    shared = read("infra/scanner/docker-compose.yml")
    if "internal: true" not in shared or re.search(r"(?m)^\s+ports:", shared):
        raise SystemExit("Shared scanner must use a private network without published ports")
    if read("apps/order/src/shared/scanner.ts") != read("apps/wedding/services/media-service/src/shared/scanner.ts"):
        raise SystemExit("Order and Wedding scanner clients diverged")
    print("Compatible image references and scanner topology are aligned.")

if __name__ == "__main__":
    main()
