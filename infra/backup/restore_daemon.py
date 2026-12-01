"""Optional dedicated, local encrypted Docker daemon for restores.

Never create, mount, format or restart a daemon. Existing production Docker
remains unchanged. A separately administered empty daemon with encrypted
data-root can be selected explicitly. Image IDs must already be available
there or be transferred by restore_images; no pull or transfer of production containers/volumes is attempted.
"""
import json
import os
import stat
import subprocess
from pathlib import Path

from archive import private_file
from staging import encrypted_mount,verify_docker_storage

def metadata(docker,fmt):
    return docker("info","--format",fmt,text=True,stdout=subprocess.PIPE,
                  stderr=subprocess.DEVNULL).stdout.strip()

def validate_socket(path):
    path=Path(path)
    if not path.is_absolute() or path.resolve(strict=True)!=path:
        raise ValueError("Dedicated Docker socket must be canonical")
    if path in (Path("/var/run/docker.sock"),Path("/run/docker.sock")) or not stat.S_ISSOCK(path.lstat().st_mode):
        raise ValueError("Dedicated Docker socket cannot be production socket")
    return path

def daemon_runner(path):
    path=validate_socket(path)
    endpoint="unix://"+str(path)
    def run(*args,**kwargs):
        # Do not let a caller's Docker context or TLS settings redirect this
        # explicitly selected local Unix socket to another daemon.
        if "env" in kwargs:
            raise ValueError("Dedicated Docker runner does not accept env overrides")
        env={k:v for k,v in os.environ.items() if k not in (
            "DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH","DOCKER_API_VERSION")}
        return subprocess.run(["docker","--host",endpoint,*args],check=True,
                              timeout=7200,env=env,**kwargs)
    return run

def validate_dedicated(production,restore):
    endpoint=production("context","inspect","--format","{{.Endpoints.docker.Host}}",
                        text=True,stdout=subprocess.PIPE).stdout.strip()
    if endpoint!="unix:///var/run/docker.sock" or os.environ.get("DOCKER_HOST","") not in ("","unix:///var/run/docker.sock") or os.environ.get("DOCKER_CONTEXT","") not in ("","default"):
        raise ValueError("Production Docker identity must be local and explicit")
    source_id,target_id=metadata(production,"{{.ID}}"),metadata(restore,"{{.ID}}")
    source_root=Path(metadata(production,"{{.DockerRootDir}}")).resolve(strict=True)
    target_raw=Path(metadata(restore,"{{.DockerRootDir}}"))
    if not target_raw.is_absolute():
        raise ValueError("Dedicated daemon must have absolute data-root")
    target_root=encrypted_mount(target_raw)
    if (not source_id or not target_id or source_id==target_id or source_root==target_root
            or source_root in target_root.parents or target_root in source_root.parents):
        raise ValueError("Restore daemon shares production identity or data-root")
    for args in (("ps","-aq"),("volume","ls","-q")):
        if restore(*args,text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL).stdout.strip():
            raise ValueError("Dedicated restore daemon must be empty of containers and volumes")
    return restore

def select_restore_docker(production,config_path=None):
    if config_path is None:
        config_path=Path.home()/".mumix-backup/restore-daemon.json"
    if not config_path.exists() and not config_path.is_symlink():
        verify_docker_storage(production)
        return production
    private_file(config_path)
    data=json.loads(config_path.read_text())
    if not isinstance(data,dict) or set(data)!={"socket"} or not isinstance(data["socket"],str):
        raise ValueError("Invalid dedicated restore daemon configuration")
    return validate_dedicated(production,daemon_runner(data["socket"]))
