"""Arsipkan objek aktif bucket privat melalui klien mc di dalam MinIO."""
import hashlib
import io
import json
import shutil
import subprocess
import tarfile
import tempfile


def mc(dc, *args, **kwargs):
    # Service credentials stay in the container. Keys travel as distinct argv entries.
    shell = ('export NO_PROXY=127.0.0.1 no_proxy=127.0.0.1 '
             'MC_HOST_snapshot="http://$MINIO_ROOT_USER:$MINIO_ROOT_PASSWORD@127.0.0.1:9000"; '
             'exec mc "$@"')
    return dc("exec", "-T", "minio", "sh", "-ec", shell, "mc", *args, **kwargs)


def entries(dc, bucket):
    result = mc(dc, "ls", "--json", "--recursive", "snapshot/"+bucket,
                text=True, stdout=subprocess.PIPE)
    for line in result.stdout.splitlines():
        item = json.loads(line)
        if item["status"] != "success" or item["type"] != "file":
            raise ValueError("Entri bucket tidak dapat diarsipkan.")
        yield item


def content_type(dc, target):
    info = mc(dc, "stat", "--json", target, text=True, stdout=subprocess.PIPE)
    return json.loads(info.stdout)["metadata"]["Content-Type"]


def checksum(stream):
    stream.seek(0)
    return hashlib.file_digest(stream, "sha256").hexdigest()


def dump(dc, bucket, path):
    inventory = {}
    with tarfile.open(path, "w") as archive:
        for seq, item in enumerate(entries(dc, bucket)):
            name = item["key"]
            target = "snapshot/"+bucket+"/"+name
            member = tarfile.TarInfo(str(seq))
            with tempfile.TemporaryFile(dir=path.parent) as data:
                mc(dc, "cat", target, stdout=data)
                member.size = data.tell()
                if member.size != item["size"] or name in inventory:
                    raise ValueError("Inventaris atau ukuran objek berubah.")
                inventory[name] = dict(member=member.name, digest=checksum(data),
                                       mime=content_type(dc, target))
                data.seek(0)
                archive.addfile(member, data)
        manifest = json.dumps(inventory).encode()
        header = tarfile.TarInfo("inventory.json")
        header.size = len(manifest)
        archive.addfile(header, io.BytesIO(manifest))
    return {name: row["digest"] for name, row in inventory.items()}


def restore(dc, bucket, path):
    if any(entries(dc, bucket)):
        raise ValueError("Bucket restore harus kosong.")
    with tarfile.open(path) as archive:
        inventory = json.load(archive.extractfile("inventory.json"))
        for key, row in inventory.items():
            target = "snapshot/"+bucket+"/"+key
            with tempfile.TemporaryFile(dir=path.parent) as data:
                # Docker reads stdin as a file descriptor, tar members are bounded streams.
                with archive.extractfile(row["member"]) as src:
                    shutil.copyfileobj(src, data)
                if checksum(data) != row["digest"]:
                    raise ValueError("Digest objek arsip berbeda.")
                data.seek(0)
                mc(dc, "pipe", "--attr", "Content-Type="+row["mime"], target,
                   stdin=data, stdout=subprocess.DEVNULL)
                data.seek(0)
                data.truncate()
                mc(dc, "cat", target, stdout=data)
                if checksum(data) != row["digest"] or content_type(dc, target) != row["mime"]:
                    raise ValueError("Pembacaan ulang objek restore berbeda.")
    if set(inventory) != {item["key"] for item in entries(dc, bucket)}:
        raise ValueError("Inventaris restore berbeda.")
    return {name: row["digest"] for name, row in inventory.items()}
