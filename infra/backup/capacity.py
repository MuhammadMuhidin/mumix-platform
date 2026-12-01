"""Production capacity preflight before downtime. No pruning or deletion."""
import shutil
import subprocess
from pathlib import Path

from preflight import DATA, measure, GIB

MIB=1024**2

def check_space(requirements, host_path, usage=shutil.disk_usage, device=None):
    """Aggregate allocations per filesystem, preserve a host disk reserve.

    A separately preallocated encrypted staging mount has its own modest
    reserve. Its backing file is already reflected in root free space.
    """
    device=device or (lambda p: p.stat().st_dev)
    host=Path(host_path)
    groups={}
    for path,required in requirements:
        path=Path(path)
        if type(required) is not int or required<0:
            raise ValueError("Invalid capacity estimate")
        key=device(path)
        if key not in groups:
            groups[key]=[path,0]
        groups[key][1]+=required
    groups.setdefault(device(host),[host,0])
    for key,(path,required) in groups.items():
        disk=usage(path)
        reserve=max(10*GIB,(disk.total+9)//10) if key==device(host) else max(128*MIB,(disk.total+19)//20)
        if disk.free<required+reserve:
            raise OSError("Insufficient free disk capacity while preserving filesystem reserve")

def estimate_product(product, docker):
    if product not in DATA:
        raise ValueError("Unknown backup product")
    def runner(*args):
        if args[0]!="docker":
            raise ValueError("Unexpected measurement command")
        return docker(*args[1:],text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL).stdout.strip()
    return sum(measure(product,service,runner) for service in DATA[product])

def pre_snapshot(product, workspace, destination, docker, host_path=Path("/")):
    """Conservative bound, not a promise: dump/physical tar overhead varies."""
    allocated=estimate_product(product,docker)
    estimated=(5*allocated+3)//4+64*MIB
    # capture, tar, decrypt and extraction/readback; ciphertext stays separate.
    check_space(((workspace,5*estimated),(destination,2*estimated)),host_path)
    return allocated

def pre_restore(archive, workspace, docker, host_path=Path("/")):
    # The archive is not compressed by our GPG format; decrypted tar + unpack +
    # volume readback need workspace capacity. Logical PG dump can expand more
    # than its size. Check actual stage/daemon free space again during restore.
    root=Path(docker("info","--format","{{.DockerRootDir}}",text=True,
                     stdout=subprocess.PIPE,stderr=subprocess.DEVNULL).stdout.strip())
    if not root.is_absolute() or not root.is_dir():
        raise ValueError("Cannot measure restore daemon storage")
    size=archive.stat().st_size+64*MIB
    check_space(((workspace,4*size),(root,4*size)),host_path)
