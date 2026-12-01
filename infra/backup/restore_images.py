"""Transfer exact archive/target engine images to a verified disposable daemon.

Never transfers containers, volumes, environment or build contexts. The caller
holds the platform serial lock. Missing images on BOTH daemons fail closed.
"""
import contextlib
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from archive import private_dir, require_space
from restore_daemon import validate_dedicated, metadata

IMAGE = re.compile(r"sha256:[a-f0-9]{64}")
RESERVE = 10 * 1024 ** 3

def image_metadata(docker, ident):
    if not isinstance(ident, str) or not IMAGE.fullmatch(ident):
        raise ValueError("Restore needs a full immutable image ID")
    try:
        result = docker("image","inspect","--format","{{json .}}",ident,text=True,
                        stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    except subprocess.CalledProcessError:
        return None
    row=json.loads(result.stdout)
    if row.get("Id")!=ident or type(row.get("Size")) is not int or row["Size"]<0:
        raise ValueError("Unexpected Docker image identity")
    return row

def required_images(product, meta, operators=()):
    if product not in ("cash","order","booking","wedding") or not isinstance(meta.get("images"),dict):
        raise ValueError("Invalid restore product or image manifest")
    services=("postgres","minio","redis-app","redis-queue") if product=="wedding" else ("postgres","minio")
    images=[meta["images"][s] for s in services]
    if product=="wedding":
        images.append(meta["mc_image"])
    images.extend(operators)
    if any(not isinstance(i,str) or not IMAGE.fullmatch(i) for i in images):
        raise ValueError("Invalid image ID in authenticated restore metadata")
    return tuple(dict.fromkeys(images))

@contextlib.contextmanager
def prepared_images(production, target, images, workspace):
    """Transfer only missing images and retain existing target images.

    Keep newly loaded images cached so interrupted cleanup cannot remove an
    operator-owned tag. They consume disk; preflight counts them through actual
    free capacity. No image deletion, pruning or production Docker changes.
    """
    workspace=private_dir(workspace)
    if any(not isinstance(i,str) or not IMAGE.fullmatch(i) for i in images):
        raise ValueError("Invalid exact image list")
    if production is target:
        for ident in images:
            if image_metadata(target,ident) is None:
                raise ValueError("Archived engine image unavailable locally")
        yield target
        return
    validate_dedicated(production,target)
    root=Path(metadata(target,"{{.DockerRootDir}}"))
    missing=[i for i in images if image_metadata(target,i) is None]
    sizes={}
    for ident in missing:
        source=image_metadata(production,ident)
        if source is None:
            raise ValueError("Archived engine image missing on both daemons")
        sizes[ident]=source["Size"]
    # Docker image Size is a planning estimate; require extra space for its tar
    # and load/unpack. Both paths may share the VPS root filesystem.
    for ident in missing:
        needed=3*sizes[ident]+64*1024**2
        require_space(workspace,needed)
        require_space(root,needed)
        if workspace.stat().st_dev==root.stat().st_dev:
            require_space(root,2*needed)
        with tempfile.TemporaryFile(dir=workspace) as stream:
            production("image","save",ident,stdout=stream,stderr=subprocess.DEVNULL)
            if stream.tell()<=0:
                raise ValueError("Empty image archive")
            stream.seek(0)
            target("image","load",stdin=stream,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        if image_metadata(target,ident) is None:
            raise ValueError("Loaded image ID differs from authenticated manifest")
    validate_dedicated(production,target)
    yield target
