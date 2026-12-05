#!/usr/bin/env python3
"""Load a verified private CI artifact; never start or alter a container."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

SOURCE = "dhi.io/postgres:17.12-alpine3.23@sha256:d07e85f063b584d7e1e53c5c7ba62686a25055e95fec88709b6798a90d7b3420"
TAG = "mumix-postgres:17.12-alpine3.23-dhi-d07e85f0"
FILES = {"manifest.json", "image.tar.zst", "SHA256SUMS"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def validate(archive, folder, digest, revision):
    require(re.fullmatch(r"[a-f0-9]{64}", digest), "Expected trusted GitHub artifact SHA256")
    require(re.fullmatch(r"[a-f0-9]{40}", revision), "Expected full CI commit SHA")
    require(sha(archive) == digest, "GitHub artifact digest mismatch")
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        require(len(entries) == len(FILES) and {e.filename for e in entries} == FILES,
                "Unexpected artifact entries")
        for entry in entries:
            limit = 1024**3 if entry.filename == "image.tar.zst" else 16384
            require(0 < entry.file_size <= limit, "Unexpected artifact size")
            with bundle.open(entry) as src, (folder / entry.filename).open("xb") as dst:
                shutil.copyfileobj(src, dst)
    expected = "\n".join(f"{sha(folder / name)}  {name}" for name in ("manifest.json", "image.tar.zst")) + "\n"
    require((folder / "SHA256SUMS").read_text() == expected, "Bundle checksums differ")
    manifest = json.loads((folder / "manifest.json").read_text())
    require(manifest.get("revision") == revision and manifest.get("source") == SOURCE
            and manifest.get("local_tag") == TAG and manifest.get("postgres_major") == 17
            and manifest.get("scope") == "candidate-only", "Unexpected source, revision or scope")
    image_id = manifest.get("image_id", "")
    require(isinstance(image_id, str) and re.fullmatch(r"sha256:[a-f0-9]{64}", image_id),
            "Invalid image ID")
    return image_id


def inspect(tag):
    result = subprocess.run(["docker", "image", "inspect", tag], capture_output=True, text=True)
    if result.returncode:
        # Distinguish missing image from unavailable daemon or permission errors.
        require("No such image" in result.stderr, "Docker image inspection failed")
        return None
    info = json.loads(result.stdout)
    require(len(info) == 1, "Unexpected image inspection result")
    return info[0]


def load(folder, image_id):
    arch = subprocess.check_output(["docker", "info", "--format", "{{.OSType}}/{{.Architecture}}"], text=True).strip()
    require(arch in ("linux/x86_64", "linux/amd64"), "CI artifact requires Linux amd64 Docker")
    current = inspect(TAG)
    if current is not None:
        require(current.get("Id") == image_id, "Existing tag differs; refusing overwrite")
    else:
        subprocess.run(["docker", "image", "load", "--input", str(folder / "image.tar.zst")], check=True)
    actual = inspect(TAG)
    require(actual and actual.get("Id") == image_id and actual.get("Os") == "linux"
            and actual.get("Architecture") == "amd64", "Loaded image identity/platform mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--artifact-sha256", required=True, help="Trusted digest from GitHub Actions artifact metadata")
    parser.add_argument("--revision", required=True, help="Exact commit of successful candidate workflow")
    parser.add_argument("--verify-only", action="store_true", help="Verify bundle without contacting Docker")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="mumix-postgres-image-") as tmp:
        folder = Path(tmp)
        image_id = validate(args.archive, folder, args.artifact_sha256.removeprefix("sha256:"), args.revision)
        if not args.verify_only:
            load(folder, image_id)
    print(f"Verified {TAG} ({image_id}). Candidate only; no database or container was changed.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, zipfile.BadZipFile) as exc:
        raise SystemExit(f"Artifact rejected: {exc}") from None
