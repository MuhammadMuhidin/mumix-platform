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
    booking = ROOT / "apps/booking/Dockerfile"
    if single_pin(booking, "bookworm-slim") != bookworm:
        raise SystemExit("booking must use the same Node base as Cash.")
    # Order intentionally uses a separate Chainguard Node build/runtime base.
    order = ROOT / "apps/order/Dockerfile"
    order_images = {image for image in FROM.findall(order.read_text()) if "/" in image or image.startswith("node:")}
    if len(order_images) != 1 or not re.fullmatch(r"cgr\.dev/chainguard/node:[a-zA-Z0-9._-]+@sha256:[0-9a-f]{64}", next(iter(order_images))):
        raise SystemExit("Order requires one digest-pinned Chainguard Node base.")
    wedding = ROOT / "apps/wedding"
    dockerfiles = sorted(wedding.glob("services/*/Dockerfile"))
    for path in dockerfiles:
        if single_pin(path, "bookworm-slim") != bookworm:
            raise SystemExit(f"{path.relative_to(ROOT)} must use the same Node base as apps/cash/Dockerfile.")
    operator = (wedding / "infra/deploy/migrate.Dockerfile").read_text()
    wolfi = {image for image in FROM.findall((ROOT / "apps/cash/Dockerfile").read_text()) if "wolfi-base:" in image}
    if len(wolfi) != 1 or set(FROM.findall(operator)) != wolfi:
        raise SystemExit("Wedding migration operator must use the same pinned Wolfi base as Cash.")
    print("Pinned Node bases verified for Landing, Wedding, Cash, Order and Booking.")


if __name__ == "__main__":
    main()
