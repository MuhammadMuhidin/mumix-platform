"""Fail closed on unexpected resolved runner configuration. Read JSON from stdin."""
import json
import sys
import os
from runner_config import resources

def require(value, message):
    if not value:
        raise ValueError(message)

def validate(config, expected_resources=None):
    limits = resources({} if expected_resources is None else expected_resources)
    require(config.get("name") == "mumix-ci", "Unexpected project")
    services = config["services"]
    require(set(services) == {"runner", "postgres", "redis"}, "Unexpected service")
    require(set(config.get("networks", {})) == {"ci"}, "Unexpected network")
    net = config["networks"]["ci"]
    require(net.get("name") == "mumix-ci-net" and net.get("driver") == "bridge", "Unexpected bridge")
    require(not net.get("external") and not net.get("enable_ipv6"), "External/IPv6 network")
    require(net.get("driver_opts", {}).get("com.docker.network.bridge.name") == "br-mumix-ci", "Unexpected interface")
    require(not config.get("volumes") and not config.get("secrets") and not config.get("configs"), "Persistent or secret configuration")
    caps = {"runner": (512, "1001:1001"), "postgres": (128, "70:70"), "redis": (64, "999:1000")}
    for name, (pids, user) in caps.items():
        cpu = float(limits[name.upper() + "_CPU"])
        mib = int(limits[name.upper() + "_MEMORY"][:-1])
        service = services[name]
        require(service.get("container_name") == "mumix-ci-" + name, "Unexpected container")
        require(service.get("user") == user and service.get("read_only") is True, "User/root filesystem")
        require(not service.get("privileged") and service.get("cap_drop") == ["ALL"] and not service.get("cap_add"), "Privileges")
        require("no-new-privileges:true" in service.get("security_opt", []), "Privilege escalation")
        require(float(service.get("cpus", 0)) == cpu and int(service.get("mem_limit", 0)) == mib*1024**2 and int(service.get("memswap_limit", 0)) == mib*1024**2 and int(service.get("pids_limit", 0)) == pids, "Resource caps")
        require(str(service.get("restart")) == "no", "Restart policy")
        for forbidden in ("ports", "expose", "volumes", "volumes_from", "devices", "device_cgroup_rules", "secrets", "configs", "extra_hosts", "env_file", "pid", "ipc", "cgroup", "cgroup_parent", "group_add", "credential_spec", "links", "external_links", "container_name_override"):
            require(not service.get(forbidden), f"{name}: forbidden {forbidden}")
        require(service.get("logging", {}).get("driver") == "local", "Unbounded log driver")
        require(service["logging"].get("options") == {"max-size": "5m", "max-file": "2"}, "Log limits")
        expected_tmpfs = {
            "runner": {"/home/runner:rw,exec,nosuid,nodev,size=2560m,uid=1001,gid=1001,mode=0700", "/tmp:rw,exec,nosuid,nodev,size=256m,uid=1001,gid=1001,mode=1777"},
            "postgres": {"/var/lib/postgresql/data:rw,nosuid,nodev,size=256m,uid=70,gid=70,mode=0700", "/var/run/postgresql:rw,nosuid,nodev,size=8m,uid=70,gid=70,mode=0770", "/tmp:rw,nosuid,nodev,size=16m,uid=70,gid=70,mode=1777"},
            "redis": {"/data:rw,nosuid,nodev,size=16m,uid=999,gid=1000,mode=0700"},
        }
        def mount_key(mount):
            path, separator, options = mount.partition(":")
            require(separator, "Missing tmpfs options")
            return path, frozenset(options.split(","))
        require({mount_key(mount) for mount in service.get("tmpfs", [])} == {mount_key(mount) for mount in expected_tmpfs[name]}, "Unexpected tmpfs")
        if name == "runner":
            require(set(service.get("networks", {})) == {"ci"} and not service.get("network_mode"), "Runner network")
            require(not service.get("environment") and not service.get("entrypoint") and not service.get("command"), "Unexpected runner config injection")
            require(service.get("sysctls") == {"net.ipv6.conf.all.disable_ipv6": "1", "net.ipv6.conf.default.disable_ipv6": "1"}, "IPv6 not disabled")
            require(service.get("image") == "mumix-ci-runner:local", "Unexpected runner image")
        else:
            require(service.get("network_mode") == "service:runner" and not service.get("networks"), "Fixture network")
            require("@sha256:" in service.get("image", ""), "Unpinned fixture")
            require(("listen_addresses=127.0.0.1" if name == "postgres" else "127.0.0.1") in service.get("command", []), "Fixture must use loopback")

if __name__ == "__main__":
    try:
        validate(json.load(sys.stdin), os.environ)
    except (ValueError, KeyError, TypeError) as error:
        print(f"CI Compose rejected: {error}", file=sys.stderr)
        sys.exit(1)
    print("CI Compose contract valid.")
