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
    # Order, Booking and Cash share pinned Debian build, Wolfi operator and
    # minimal glibc runtime images; never silently fall back to floating tags.
    cash = ROOT / "apps/cash/Dockerfile"
    cash_images = {image for image in FROM.findall(cash.read_text())
                   if "/" in image or image.startswith("node:")}
    wolfi_pattern = r"docker\.io/chainguard/wolfi-base:latest@sha256:[0-9a-f]{64}"
    runtime_pattern = r"cgr\.dev/chainguard/glibc-dynamic(?::latest)?@sha256:[0-9a-f]{64}"
    if (len(cash_images) != 3 or bookworm not in cash_images
            or sum(bool(re.fullmatch(wolfi_pattern, image)) for image in cash_images) != 1
            or sum(bool(re.fullmatch(runtime_pattern, image)) for image in cash_images) != 1):
        raise SystemExit("Cash requires pinned Node 24, Wolfi and glibc runtime bases.")
    for product in ("order", "booking", "kos", "laundry", "absen"):
        path = ROOT / f"apps/{product}/Dockerfile"
        images = {image for image in FROM.findall(path.read_text())
                  if "/" in image or image.startswith("node:")}
        if single_pin(path, "bookworm-slim") != bookworm or images != cash_images:
            raise SystemExit(f"{product} must use the same pinned build, operator and runtime bases as Cash.")
    minio = re.compile(r"docker\.io/chainguard/minio:latest@sha256:[0-9a-f]{64}")
    order = (ROOT / "apps/order/docker-compose.yml").read_text()
    pins = minio.findall(order)
    if len(pins) != 1:
        raise SystemExit("Order requires one pinned MinIO default.")
    for product in ("cash", "order", "booking", "kos", "laundry", "absen"):
        context = ROOT / "apps" / product
        if "'nodejs-24>=24.24.0-r0'" not in (context / "Dockerfile").read_text():
            raise SystemExit(f"{product} must enforce the patched Wolfi Node 24 floor.")
        if product in ("cash", "booking") and FROM.findall((context / "infra/minio.Dockerfile").read_text()) != pins:
            raise SystemExit(f"{product} must use the same pinned MinIO as Order.")
    print("Pinned Node bases verified for all seven applications.")


if __name__ == "__main__":
    main()
