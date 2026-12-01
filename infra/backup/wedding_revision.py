"""Find a compatible active Wedding revision by immutable image tags and histories."""
import hashlib
import re
import subprocess
from pathlib import Path

APP=Path(__file__).resolve().parents[2]/"apps/wedding"
ROOT=APP.parents[1]
DOMAINS=("auth","order","invitation","media")
CONTEXTS=("services/web-frontend","services/auth-service","services/backend",
          "services/order-service","services/invitation-service","services/media-service",
          "infra/minio/Dockerfile","infra/minio/Dockerfile.mc","infra/minio/runtime-policy.json","infra/minio/provision.sh")

def git(*args,binary=False):
    result=subprocess.run(["git","-C",str(ROOT),*args],check=True,stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL,timeout=30)
    return result.stdout if binary else result.stdout.decode().strip()

def combined_hash(values):
    raw=("".join(x+"\n" for x in values)).encode()
    return hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()

def image_tags(revision):
    if not re.fullmatch(r"[a-f0-9]{40}",revision):
        raise ValueError("Invalid Wedding revision")
    rows=git("rev-parse",*(revision+":apps/wedding/"+p for p in CONTEXTS)).splitlines()
    if len(rows)!=len(CONTEXTS) or any(not re.fullmatch(r"[a-f0-9]{40}",x) for x in rows):
        raise ValueError("Incomplete Wedding source trees")
    return {"frontend":"wedding-frontend:"+rows[0],"core":"wedding-core:"+rows[1],
            "backend":"wedding-backend:"+combined_hash(rows[2:6]),
            "worker":"wedding-backend:"+combined_hash(rows[2:6]),
            "minio":"wedding-minio:"+rows[6],
            "minio-init":"wedding-minio-init:"+combined_hash(rows[7:10])}

def histories(revision):
    result={}
    for domain in DOMAINS:
        prefix="apps/wedding/services/"+domain+"-service/prisma/migrations/"
        paths=git("ls-tree","-r","--name-only",revision,"--",prefix).splitlines()
        rows=[]
        for path in paths:
            if not path.startswith(prefix) or not path.endswith("/migration.sql"):
                continue
            name=path.removeprefix(prefix).removesuffix("/migration.sql")
            if "/" in name or not name:
                raise ValueError("Unexpected Wedding migration path")
            rows.append(name+":"+hashlib.sha256(git("show",revision+":"+path,binary=True)).hexdigest())
        if not rows:
            raise ValueError("Missing Wedding migration history")
        result[domain]=sorted(rows)
    return result

def compatible_source(revision,target):
    try:
        git("diff","--quiet",revision,target,"--","apps/wedding/docker-compose.yml",
            "apps/wedding/.env.example","apps/wedding/infra/redis","apps/wedding/infra/minio")
        return True
    except subprocess.CalledProcessError:
        return False

def find_source(target,live_tags,actual):
    candidates=[target]+git("rev-list","--max-count=250",target,"--","apps/wedding").splitlines()
    for revision in dict.fromkeys(candidates):
        try:
            tags=image_tags(revision)
            if any(tags.get(k)!=v for k,v in live_tags.items()):
                continue
            if compatible_source(revision,target) and histories(revision)==actual:
                return revision
        except (ValueError,subprocess.CalledProcessError):
            continue
    raise ValueError("Cannot prove active Wedding source revision from live images and histories")
