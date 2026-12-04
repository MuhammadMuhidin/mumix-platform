"""Narrow proxy IP reconfiguration, with a durable interruption guard.

Run with ingress closed and verified encrypted backup. No client activation,
schema changes, Compose changes, image updates or production approval.
"""
import hashlib
import json
import os
import secrets
from ipaddress import ip_address
import ops


def source_ip():
    raw = ops.output("docker", "inspect", "--format",
                     '{{json (index .NetworkSettings.Networks "identity_front")}}',
                     "nginx-proxy-manager")
    entry = json.loads(raw)
    if not isinstance(entry, dict) or not entry.get("IPAddress"):
        ops.fail("NPM belum terhubung ke identity_front")
    address = ip_address(entry["IPAddress"])
    if address.version != 4 or address.is_loopback or address.is_unspecified or address.is_multicast:
        ops.fail("IP NPM tidak valid")
    server = json.loads(ops.output("docker", "inspect", "--format",
                                   '{{json (index .NetworkSettings.Networks "identity_front")}}',
                                   "identity-server"))
    if not isinstance(server, dict) or server.get("NetworkID") != entry.get("NetworkID") or not entry.get("NetworkID"):
        ops.fail("Network NPM dan Identity berbeda")
    return str(address)


def candidate_values(values, address):
    return {**values, "IDENTITY_PROXY_TRUSTED_ADDRESSES": address}


def replace_env(data, old, new):
    key = "IDENTITY_PROXY_TRUSTED_ADDRESSES="
    lines = data.splitlines(keepends=True)
    matches = [i for i, line in enumerate(lines) if line.startswith(key)]
    if len(matches) != 1 or lines[matches[0]].rstrip("\r\n") != key + old:
        ops.fail("Konfigurasi proxy berubah; operasi dibatalkan")
    i = matches[0]
    ending = lines[i][len(lines[i].rstrip("\r\n")):]
    lines[i] = key + new + ending
    return "".join(lines)


def atomic_write(path, data):
    temp = path.with_name(path.name + "-" + secrets.token_hex(8) + ".tmp")
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, "w") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        temp.replace(path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        temp.unlink(missing_ok=True)


def runtime_proxy():
    # Filter on the host without printing the environment (which contains a DB secret).
    raw = ops.output("docker", "inspect", "--format", "{{json .Config.Env}}", "identity-server")
    rows = [v.split("=", 1)[1] for v in json.loads(raw) if v.startswith("KC_PROXY_TRUSTED_ADDRESSES=")]
    if len(rows) != 1:
        ops.fail("Konfigurasi proxy container tidak valid")
    return rows[0]


def main(automatic_backup=False):
    if os.environ.get("IDENTITY_PROXY_APPROVAL") != "ingress-closed":
        ops.fail("Tutup ingress Identity; persetujuan IDENTITY_PROXY_APPROVAL=ingress-closed diperlukan")
    with ops.lock():
        pending = ops.STATE / "proxy-reconfigure-pending.json"
        if pending.exists() or pending.is_symlink():
            ops.fail("Rekonfigurasi sebelumnya terinterupsi; inspeksi manual dengan ingress tertutup")
        values = ops.config()
        if ops.output("git", "status", "--porcelain", "--", ".", "../../Makefile", "../../infra/deploy/product.sh"):
            ops.fail("Checkout Identity harus bersih")
        if not ops.RELEASE.is_file() or ops.RELEASE.is_symlink() or ops.RELEASE.stat().st_mode & 0o077:
            ops.fail("Rilis sehat Identity tidak tercatat")
        record = json.loads(ops.RELEASE.read_text())
        current = record["current"]
        observed = ops.release_config(values)
        if any(observed[k] != current[k] for k in ("image", "realm", "compose", "settings")):
            ops.fail("Konfigurasi existing berbeda dari rilis; recovery diperlukan")
        if ops.output("docker", "inspect", "--format", "{{.Config.Image}}", "identity-server") != current["image"]:
            ops.fail("Image container berbeda dari rilis")
        ops.verify()
        old = values["IDENTITY_PROXY_TRUSTED_ADDRESSES"]
        if runtime_proxy() != old:
            ops.fail("Konfigurasi container berbeda dari .env")
        new = source_ip()
        if old == new:
            print("Trusted proxy sudah sesuai")
            return
        data = ops.ENV.read_text()
        updated = replace_env(data, old, new)
        desired = ops.release_config(candidate_values(values, new))
        print("Trusted proxy:", old, "->", new)
        if input("Ketik UBAH PROXY untuk konfirmasi: ") != "UBAH PROXY":
            ops.fail("Konfirmasi tidak cocok")
        if automatic_backup:
            from maintenance_backup import create
            create(values)
        else:
            ops.verified_backup()
        # Store only IPs and release digests; original .env remains private.
        atomic_write(pending, json.dumps({"old": old, "new": new, "current": current, "desired": desired}))
        rollout = ("up", "-d", "--no-deps", "--force-recreate", "--pull", "never",
                   "--wait", "--wait-timeout", "300", "server")
        try:
            atomic_write(ops.ENV, updated)
            ops.compose(*rollout)
            ops.verify()
            if source_ip() != new or runtime_proxy() != new:
                ops.fail("IP proxy berubah saat rollout")
            # Older rollback record cannot be used across changed settings.
            ops.save_release(desired)
        except (Exception, SystemExit):
            atomic_write(ops.ENV, data)
            ops.compose(*rollout)
            ops.verify()
            if runtime_proxy() != old:
                ops.fail("Rollback proxy gagal; ingress harus tetap tertutup")
            ops.save_release(current, record.get("previous"))
            pending.unlink()
            raise
        pending.unlink()
        print("Trusted proxy diperbarui; periksa HTTPS dan MFA sebelum membuka ingress.")


if __name__ == "__main__":
    main()
