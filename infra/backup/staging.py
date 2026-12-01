"""Fail closed unless sensitive staging is on a verified local encrypted filesystem.

No disks, mounts or keys are created by this module. Provider-side encryption
cannot be proven by a host block-device inspection; use a mounted dm-crypt
filesystem. Keep Docker's data root encrypted too when restoring real data.
"""
import json
import os
import subprocess
from pathlib import Path

from archive import private_dir, private_file

def encrypted_ancestry(nodes):
    """Every underlying path to a physical leaf must pass through dm-crypt."""
    if not isinstance(nodes,list) or not nodes:
        return False
    def visit(node, protected=False):
        protected=protected or node.get("type")=="crypt"
        children=node.get("children") or []
        if not children:
            return protected
        return all(visit(child,protected) for child in children)
    return all(visit(node) for node in nodes)

def encrypted_mount(path, run=subprocess.run):
    path=Path(path)
    if not path.is_absolute() or path.resolve()!=path or not path.is_dir():
        raise ValueError("Encrypted workspace requires canonical absolute directory")
    mount=json.loads(run(["findmnt","--json","--target",str(path),"--output","SOURCE,FSTYPE"],
                        check=True,text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=15).stdout)
    rows=mount.get("filesystems",[])
    if len(rows)!=1:
        raise ValueError("Cannot identify staging mount")
    row=rows[0]
    # Restrict to single-device, directly inspectable local filesystems.
    if row.get("fstype") not in ("ext4","xfs") or not row.get("source","").startswith("/dev/") or "[" in row["source"]:
        raise ValueError("Staging must be on local dm-crypt ext4/xfs")
    blocks=json.loads(run(["lsblk","--inverse","--tree","--json","--output","PATH,TYPE",row["source"]],
                          check=True,text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=15).stdout)
    if not encrypted_ancestry(blocks.get("blockdevices")):
        raise ValueError("No verified dm-crypt backing for sensitive staging")
    return path

def staging_for(product):
    from archive import PRODUCTS
    if product not in PRODUCTS:
        raise ValueError("Unknown staging product")
    root=private_dir(Path.home()/".mumix-backup")
    config=root/"staging.json"
    private_file(config)
    data=json.loads(config.read_text())
    if set(data)!={"path","key_escrow_confirmed"} or data["key_escrow_confirmed"] is not True:
        raise ValueError("One-time encrypted staging and key escrow confirmation required")
    base=private_dir(encrypted_mount(Path(data["path"])))
    return private_dir(base/product)

def verify_docker_storage(docker):
    # Docker-managed restore volumes can contain decrypted personal data.
    # Remote daemons are not supported: mount validation is local to this host.
    if os.environ.get("DOCKER_HOST","") not in ("","unix:///var/run/docker.sock") or os.environ.get("DOCKER_CONTEXT","") not in ("","default"):
        raise ValueError("Restore requires verified local Docker daemon")
    endpoint=docker("context","inspect","--format","{{.Endpoints.docker.Host}}",text=True,stdout=subprocess.PIPE).stdout.strip()
    if endpoint!="unix:///var/run/docker.sock":
        raise ValueError("Unexpected Docker endpoint")
    root=docker("info","--format","{{.DockerRootDir}}",text=True,stdout=subprocess.PIPE).stdout.strip()
    encrypted_mount(Path(root))
