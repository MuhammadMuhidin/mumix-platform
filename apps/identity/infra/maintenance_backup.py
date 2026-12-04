"""Interactive encrypted maintenance snapshot and isolated PostgreSQL restore.

This is a logical restore check, not the full Keycloak/MFA disaster recovery gate.
No production database is restored or modified.
"""
import getpass
import os
import re
import sys
import secrets
import subprocess
import time
import ops


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def password():
    first = getpass.getpass("Passphrase backup baru (min 20 karakter): ")
    second = getpass.getpass("Ulangi passphrase backup: ")
    if first != second or not 20 <= len(first) <= 256 or "\n" in first or "\r" in first:
        ops.fail("Passphrase tidak cocok atau tidak valid")
    return first


def gpg_process(passphrase, args, **kwargs):
    # Passphrase is never placed in argv, environment, logs or an on-disk file.
    read_fd, write_fd = os.pipe()
    try:
        os.write(write_fd, (passphrase + "\n").encode())
        os.close(write_fd)
        write_fd = None
        return subprocess.Popen(
            ["gpg", "--batch", "--no-tty", "--pinentry-mode", "loopback",
             "--no-symkey-cache", "--passphrase-fd", str(read_fd), *args],
            pass_fds=(read_fd,), stderr=subprocess.DEVNULL, **kwargs)
    finally:
        os.close(read_fd)
        if write_fd is not None:
            os.close(write_fd)


def pipe_checked(producer, consumer):
    try:
        consumer.wait(timeout=600)
        producer.wait(timeout=30)
        if producer.returncode != 0 or consumer.returncode != 0:
            ops.fail("Backup/restore stream gagal")
    finally:
        for proc in (producer, consumer):
            if proc.poll() is None:
                proc.kill()
                proc.wait()


def encrypt_dump(path, phrase):
    with path.open("xb") as target:
        producer = subprocess.Popen(
            ["docker", "exec", "identity-postgres", "pg_dump", "--format=custom",
             "--no-owner", "--no-acl", "--username=identity", "identity"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        try:
            consumer = gpg_process(phrase, ["--symmetric", "--cipher-algo", "AES256", "--output", "-"],
                                   stdin=producer.stdout, stdout=target)
        except BaseException:
            producer.stdout.close()
            producer.kill()
            producer.wait()
            raise
        producer.stdout.close()
        pipe_checked(producer, consumer)
        target.flush()
        os.fsync(target.fileno())
    if path.stat().st_size == 0:
        ops.fail("Backup database kosong")


def encrypt_env(path, phrase):
    with ops.ENV.open("rb") as source, path.open("xb") as target:
        proc = gpg_process(phrase, ["--symmetric", "--cipher-algo", "AES256", "--output", "-"],
                           stdin=source, stdout=target)
        if proc.wait(timeout=60) != 0:
            ops.fail("Backup konfigurasi gagal")
        target.flush()
        os.fsync(target.fileno())
    # Confirm the encrypted configuration can be recovered, without printing secrets.
    proc = gpg_process(phrase, ["--decrypt", str(path)], stdout=subprocess.PIPE)
    restored, _ = proc.communicate(timeout=60)
    if proc.returncode != 0 or not secrets.compare_digest(restored, ops.ENV.read_bytes()):
        ops.fail("Verifikasi backup konfigurasi gagal")


def restore_check(path, phrase, image):
    name = "identity-restore-check-" + secrets.token_hex(8)
    container = None
    try:
        # No published ports, no host mounts and no route to production containers.
        # Trust is restricted to this disposable, networkless container.
        container = subprocess.check_output(
            ["docker", "run", "--detach", "--rm", "--network", "none",
             "--name", name, "--memory", "512m", "--cpus", "0.5",
             "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "-e", "POSTGRES_USER=identity",
             "-e", "POSTGRES_DB=identity", "--pull", "never", image], text=True).strip()
        if not re.fullmatch(r"[a-f0-9]{64}", container):
            ops.fail("ID container restore tidak valid")
        deadline = time.monotonic() + 90
        while True:
            if subprocess.run(["docker", "exec", container, "pg_isready", "-h", "127.0.0.1",
                               "-U", "identity", "-d", "identity"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                break
            if time.monotonic() >= deadline:
                ops.fail("PostgreSQL restore tidak siap")
            time.sleep(2)
        producer = gpg_process(phrase, ["--decrypt", str(path)], stdout=subprocess.PIPE)
        try:
            consumer = subprocess.Popen(
                ["docker", "exec", "-i", container, "pg_restore", "--exit-on-error",
                 "--no-owner", "--no-acl", "-U", "identity", "-d", "identity"],
                stdin=producer.stdout, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except BaseException:
            producer.stdout.close()
            producer.kill()
            producer.wait()
            raise
        producer.stdout.close()
        pipe_checked(producer, consumer)
        query = """SELECT (SELECT count(*) FROM realm WHERE name IN ('master','mumix-admin')) = 2
                   AND EXISTS (SELECT 1 FROM user_entity)
                   AND EXISTS (SELECT 1 FROM credential);"""
        result = subprocess.check_output(["docker", "exec", container, "psql", "-X", "-qAt",
                                          "-v", "ON_ERROR_STOP=1", "-U", "identity", "-d", "identity",
                                          "-c", query], text=True).strip()
        if result != "t":
            ops.fail("Data realm/akun hasil restore tidak valid")
    finally:
        if container:
            run("docker", "rm", "-f", "-v", container, stdout=subprocess.DEVNULL)


def create(values):
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        ops.fail("Terminal interaktif diperlukan untuk backup")
    if not re.fullmatch(r"postgres:17-bookworm@sha256:[a-f0-9]{64}", values["POSTGRES_IMAGE"]):
        ops.fail("Image PostgreSQL backup tidak valid")
    phrase = password()
    os.umask(0o077)
    root = ops.STATE / "maintenance-backups"
    root.mkdir(mode=0o700, exist_ok=True)
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode & 0o077:
        ops.fail("Direktori backup harus privat")
    folder = root / (time.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(6))
    folder.mkdir(mode=0o700)
    db = folder / "identity.gpg"
    print("Membuat backup terenkripsi database dan konfigurasi...", flush=True)
    try:
        encrypt_dump(db, phrase)
        encrypt_env(folder / "env.gpg", phrase)
        print("Menguji restore PostgreSQL pada container tanpa network...", flush=True)
        restore_check(db, phrase, values["POSTGRES_IMAGE"])
    except (OSError, subprocess.SubprocessError):
        ops.fail("Backup atau restore gagal; konfigurasi Identity belum diubah")
    # Proof is written only after actual decryption and logical restore succeed.
    marker = folder / "logical-restore.sha256"
    with marker.open("x") as f:
        f.write(ops.sha(db) + "\n")
        f.flush()
        os.fsync(f.fileno())
    print("Backup dan restore SQL lulus:", folder)
    print("Simpan passphrase dan salin backup ke lokasi aman terpisah.")
    return db
