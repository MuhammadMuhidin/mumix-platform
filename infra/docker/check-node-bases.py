"""Keep the compatible Node base layers aligned without changing runtime images."""
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[2]
FROM = re.compile(r"^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)", re.IGNORECASE | re.MULTILINE)


def single_pin(path, variant):
    images = {image for image in FROM.findall(path.read_text()) if image.startswith("node:")}
    if len(images) == 1:
        image = images.pop()
        if re.fullmatch(rf"node:24-{variant}@sha256:[0-9a-f]{{64}}", image):
            return image
    raise SystemExit(f"{path.relative_to(ROOT)} requires one pinned Node 24 {variant} base.")


def main():
    single_pin(ROOT / "apps/landing/Dockerfile", "alpine")
    bookworm = single_pin(ROOT / "apps/cash/Dockerfile", "bookworm-slim")
    for product in ("order", "booking"):
        path = ROOT / "apps" / product / "Dockerfile"
        if single_pin(path, "bookworm-slim") != bookworm:
            raise SystemExit(f"{product} must use the same Node base as Cash.")
    wedding = ROOT / "apps/wedding"
    dockerfiles = sorted(wedding.glob("services/*/Dockerfile")) + [wedding / "infra/deploy/migrate.Dockerfile"]
    for path in dockerfiles:
        if single_pin(path, "bookworm-slim") != bookworm:
            raise SystemExit(f"{path.relative_to(ROOT)} must use the same Node base as apps/cash/Dockerfile.")
    print("Pinned Node bases verified for Landing, Wedding, Cash, Order and Booking.")


if __name__ == "__main__":
    main()
