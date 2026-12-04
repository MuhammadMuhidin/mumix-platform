"""One-command activation and browser acceptance on a PREPARED DISPOSABLE fixture.

Never run against production. The five clients start disabled. Before binding,
failure rolls back the application flags; after binding, recovery is forward-only
with the same subject, client secrets and state keys. No password fallback.
"""
import argparse
import fcntl
from getpass import getpass
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import ssl
import subprocess
import sys
import time
from http.client import HTTPSConnection
from urllib.parse import urlencode, urlsplit

import preflight
import staging_clients as contracts
from proxy_reconfigure import atomic_write

ROOT = Path(__file__).resolve().parents[3]
IDENTITY = ROOT / "apps/identity"
PRODUCTS = ("booking", "cash", "order", "wedding")
CLIENTS = (*PRODUCTS, "portal")
STATE = IDENTITY / ".state" / "sso-staging"
KEYS = {"ADMIN_SSO_ENABLED", "ADMIN_SSO_CLIENT_SECRET", "ADMIN_SSO_STATE_KEY"}
SYNTHETIC = re.compile(r"identity-test-[a-z0-9._-]{1,100}")
EMAIL = re.compile(r"identity-test-[a-z0-9._-]{1,100}@example\.invalid")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def private(path):
    require(path.is_absolute() and path.is_file() and not path.is_symlink()
            and path.stat().st_mode & 0o777 == 0o600, "File privat 0600 diperlukan: " + str(path))
    return path


def safe_env():
    # Avoid Compose overrides, inherited credentials, build flags and public proxies.
    return {k: v for k, v in os.environ.items() if k in (
        "PATH", "HOME", "USER", "LOGNAME", "DOCKER_CONFIG", "XDG_RUNTIME_DIR",
        "DISPLAY", "XAUTHORITY", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "LANG",
        "LC_ALL", "NODE_EXTRA_CA_CERTS")}
    

def run(args, cwd=ROOT, extra=None, data=None, capture=False, timeout=900):
    env = {**safe_env(), "IDENTITY_TEST_ONLY": "disposable", **(extra or {})}
    result = subprocess.run(args, cwd=cwd, env=env, input=data, text=True,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.PIPE if capture else None, timeout=timeout)
    require(result.returncode == 0, "Operasi gagal: " + str(args[0]))
    return result.stdout.strip() if capture else None


def fixture(path):
    data = json.loads(private(path).read_text())
    admin = data["admin"]
    require(SYNTHETIC.fullmatch(admin["username"]) and isinstance(admin["password"], str)
            and len(admin["password"]) >= 15 and re.fullmatch(r"[A-Z2-7]{16,128}", admin["totp"]),
            "Gunakan akun Identity sintetis dengan MFA yang sudah terdaftar.")
    accounts = data["localAdmins"]
    require(set(accounts) == set(PRODUCTS), "Empat admin lokal sintetis diperlukan.")
    for product in PRODUCTS:
        require((EMAIL if product in ("cash", "wedding") else SYNTHETIC).fullmatch(accounts[product]),
                "Akun admin lokal bukan fixture sintetis: " + product)
    for key, field, pattern in (
        ("bookingOwner", "username", SYNTHETIC), ("orderOwner", "username", SYNTHETIC),
        ("cashCustomer", "email", EMAIL), ("weddingCustomer", "email", EMAIL)):
        user = data[key]
        require(pattern.fullmatch(user[field]) and isinstance(user["password"], str)
                and len(user["password"]) >= 15, "Fixture pelanggan tidak valid: " + key)
    return data


def env_path(product):
    current = ROOT / "apps" / product / ".env"
    if product in ("booking", "order"):
        legacy = current.parent / ".state" / product / "stack.env"
        require(not ((legacy.exists() or legacy.is_symlink()) and (current.exists() or current.is_symlink())),
                "Dua konfigurasi ditemukan: " + product)
        if legacy.exists() or legacy.is_symlink():
            current = legacy
    return private(current)


def settings(text):
    result = {}
    for line in text.splitlines():
        if not line or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition("=")
        require(sep and key not in result, "Format konfigurasi tidak valid")
        result[key] = value
    return result


def set_sso(text, client):
    settings(text)
    rows = [line for line in text.splitlines() if line.partition("=")[0] not in KEYS]
    rows += ["ADMIN_SSO_ENABLED=1", "ADMIN_SSO_CLIENT_SECRET=" + client["secret"],
             "ADMIN_SSO_STATE_KEY=" + client["state"]]
    return "\n".join(rows) + "\n"


def product_op(product, action, account="", subject=""):
    directory = ROOT / "apps" / product
    args = (["bash", str(ROOT / "infra/deploy/wedding.sh"), action] if product == "wedding"
            else ["python3", "infra/ops.py", action])
    extra = {"IDENTITY_STAGE_ACCOUNT": account}
    if product == "wedding":
        extra["COMPOSE_PROJECT_NAME"] = "wedding"
    run(args, cwd=directory, extra=extra, data=subject + "\n" if subject else None)


def runtime_flag(product, value):
    containers = ["wedding-core", "wedding-frontend"] if product == "wedding" else [product + "-frontend"]
    for name in containers:
        # Never print the whole container environment.
        raw = json.loads(run(["docker", "inspect", "--format", "{{json .Config.Env}}", name], capture=True))
        matches = [v.split("=", 1)[1] for v in raw if v.startswith("ADMIN_SSO_ENABLED=")]
        require((matches or ["0"]) == [value], "Flag container tidak sesuai: " + name)


def private_dns():
    # Do not use the production DNS resolution from the application containers.
    code = """require('node:dns').lookup('auth.mumix.biz.id',{all:true},(e,a)=>{
        if(e||!a.length)process.exit(1);console.log(JSON.stringify(a.map(x=>x.address)))})"""
    for product, container in preflight.PRODUCT_CONTAINERS.items():
        addresses = json.loads(run(["docker", "exec", container, "node", "-e", code], capture=True))
        require(addresses and all(ipaddress.ip_address(a).is_private and
                not ipaddress.ip_address(a).is_unspecified for a in addresses),
                "DNS Identity bukan jaringan staging privat: " + product)
        preflight.product_egress(product)


class LocalTLS(HTTPSConnection):
    """TLS verification uses the expected host; socket is restricted to loopback."""
    def __init__(self, host, port, context):
        super().__init__(host, 443, context=context, timeout=15)
        self.local_port = port
        self.tls_context = context

    def connect(self):
        raw = socket.create_connection(("127.0.0.1", self.local_port), timeout=15)
        try:
            self.sock = self.tls_context.wrap_socket(raw, server_hostname=self.host)
        except BaseException:
            raw.close()
            raise


def request(port, context, path, method="GET", body=None, token=None, host="auth.mumix.biz.id"):
    connection = LocalTLS(host, port, context)
    headers = {"Host": host, "Accept": "application/json", "User-Agent": "MUMIX-SSO-Staging/1.0"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/json"
    try:
        connection.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
        response = connection.getresponse()
        data = response.read(2 * 1024 * 1024 + 1)
        require(len(data) <= 2 * 1024 * 1024, "Respons staging terlalu besar")
        return response.status, data
    finally:
        connection.close()


def public_ingress(port, context):
    status, data = request(port, context, "/realms/mumix-admin/.well-known/openid-configuration")
    require(status == 200, "Discovery staging gagal")
    preflight.discovery_document(json.loads(data))
    status, data = request(port, context, "/realms/mumix-admin/protocol/openid-connect/certs")
    require(status == 200, "JWKS staging gagal")
    preflight.signing_keys(json.loads(data))
    for path in preflight.DENIED:
        status, _ = request(port, context, path)
        require(status in (403, 404), "Rute publik harus ditolak: " + path)


def admin_api(port, context, token):
    def call(path, method="GET", body=None):
        status, data = request(port, context, contracts.REALM + path, method, body, token)
        require(status == (204 if method == "PUT" else 200),
                "Admin API menolak " + method + " " + path.split("?")[0] + " HTTP " + str(status))
        return json.loads(data) if data else None
    return call


def account_subject(api, admin):
    rows = api("/users?" + urlencode({"username": admin["username"], "exact": "true"}))
    matches = [x for x in rows if x.get("username") == admin["username"] and x.get("enabled") is True]
    require(len(matches) == 1 and contracts.UUID.fullmatch(matches[0].get("id", "")),
            "Akun Identity staging tidak ditemukan secara unik")
    subject = matches[0]["id"]
    require(not matches[0].get("requiredActions"), "Selesaikan enrollment MFA dan recovery code akun sintetis.")
    require(any(c.get("type") == "otp" for c in api("/users/" + subject + "/credentials")), "OTP belum terdaftar")
    roles = {x.get("name") for x in api("/users/" + subject + "/role-mappings/realm/composite")}
    require({p + "-admin" for p in PRODUCTS} <= roles, "Role empat produk belum lengkap")
    return subject


def client_record(api, realm, product, expected_id=None):
    name = "mumix-" + product
    expected = next(c for c in realm["clients"] if c["clientId"] == name)
    matches = [x for x in api("/clients?" + urlencode({"clientId": name})) if x.get("clientId") == name]
    require(len(matches) == 1 and contracts.UUID.fullmatch(matches[0].get("id", "")), "Client tidak unik: " + name)
    cid = matches[0]["id"]
    require(expected_id is None or cid == expected_id, "Client berubah: " + name)
    current = api("/clients/" + cid)
    # Validate full imported contract, independent of the current enabled bit.
    contracts.validate_client({**current, "enabled": False}, expected, product)
    roles = {x.get("name") for x in api("/clients/" + cid + "/scope-mappings/realm")}
    require(roles == ({p + "-admin" for p in PRODUCTS} if product == "portal" else {product + "-admin"}),
            "Scope role berbeda: " + name)
    return cid, current


def configure_clients(api, realm, clients, enabled):
    for product in CLIENTS:
        item = clients[product]
        cid, current = client_record(api, realm, product, item["id"])
        updated = {**current, "enabled": enabled}
        if enabled:
            updated["secret"] = item["secret"]
        api("/clients/" + cid, "PUT", updated)
        require(api("/clients/" + cid).get("enabled") is enabled, "Status client tidak cocok: " + product)
        if enabled:
            require(api("/clients/" + cid + "/client-secret").get("value") == item["secret"],
                    "Secret client tidak cocok: " + product)


def portal_command(*args):
    run(["docker", "compose", "--project-name", "identity", "--env-file", str(IDENTITY / ".env"),
         "--env-file", str(STATE / "portal.env"), "-f", "docker-compose.yml",
         "-f", "docker-compose.portal.yml", *args], cwd=IDENTITY)


def save(journal):
    atomic_write(STATE / "journal.json", json.dumps(journal))


def browser(args, script):
    print("Menjalankan browser:", script, flush=True)
    run(["node", "--test", script], cwd=IDENTITY / "portal", capture=True, extra={
        "IDENTITY_TEST_PRODUCT_FIXTURE": str(args.fixture),
        "IDENTITY_TEST_CHROMIUM": str(args.chromium),
        "IDENTITY_TEST_PROXY_PORT": str(args.proxy_port),
        "IDENTITY_TEST_CA": str(args.ca),
        "IDENTITY_STAGE_JOURNAL": str(STATE / "journal.json"),
    }, timeout=600)
    print("LULUS browser:", script)


def rollback_before_binding(api, realm, journal):
    # Keep the journal if rollback fails; no automatic unbinding ever occurs.
    for product in PRODUCTS:
        path = env_path(product)
        atomic_write(path, private(STATE / (product + ".original")).read_text())
        product_op(product, "sso-stage")
        runtime_flag(product, "0")
    configure_clients(api, realm, journal["clients"], False)
    portal_command("stop", "portal")
    journal["phase"] = "rolled-back"
    save(journal)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", type=Path, required=True)
    parser.add_argument("--ca", type=Path, required=True)
    parser.add_argument("--chromium", type=Path, required=True)
    parser.add_argument("--admin-port", type=int, required=True)
    parser.add_argument("--proxy-port", type=int, required=True)
    args = parser.parse_args()
    require(os.environ.get("IDENTITY_TEST_ONLY") == "disposable",
            "Hanya VM disposable dengan data sintetis, bukan VPS produk.")
    require(sys.stdin.isatty() and sys.stderr.isatty(), "Terminal interaktif diperlukan")
    require(all(1024 < p <= 65535 for p in (args.admin_port, args.proxy_port))
            and args.admin_port != args.proxy_port, "Listener admin dan publik staging harus berbeda")
    require(args.ca.is_absolute() and args.ca.is_file() and args.chromium.is_absolute()
            and args.chromium.is_file(), "CA dan Chromium staging diperlukan")
    data = fixture(args.fixture)
    require(input("Ketik STAGING DISPOSABLE untuk konfirmasi: ") == "STAGING DISPOSABLE", "Konfirmasi tidak cocok")
    context = ssl.create_default_context(cafile=str(args.ca))
    revision = run(["git", "rev-parse", "HEAD"], capture=True)
    require(not run(["git", "status", "--porcelain"], capture=True), "Checkout harus bersih")
    require(not any(k.startswith("COMPOSE_") or k in KEYS for k in os.environ), "Hapus override Compose/SSO")
    require(not any(k in os.environ for k in ("DOCKER_HOST","DOCKER_CONTEXT")), "Gunakan daemon Docker lokal tanpa override")
    endpoint = run(["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], capture=True)
    require(endpoint.startswith("unix://"), "Daemon staging harus lokal")
    preflight.local_checks()
    public_ingress(args.proxy_port, context)
    private_dns()
    run(["npm", "ci"], cwd=IDENTITY / "portal")
    realm = json.loads((IDENTITY / "realm/mumix-admin-realm.json").read_text())
    token = getpass("Token operator Keycloak staging berumur pendek: ")
    require(re.fullmatch(r"[A-Za-z0-9_.-]{32,16384}", token), "Token tidak valid")
    api = admin_api(args.admin_port, context, token)
    subject = account_subject(api, data["admin"])
    os.umask(0o077)
    require(not STATE.parent.is_symlink(), "State symlink ditolak")
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    require(not STATE.is_symlink() and STATE.stat().st_mode & 0o077 == 0, "State staging harus privat")
    fd = os.open(STATE / "lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        journal_file = STATE / "journal.json"
        if journal_file.exists() or journal_file.is_symlink():
            journal = json.loads(private(journal_file).read_text())
            require(journal["revision"] == revision and journal["subject"] == subject
                    and journal["accounts"] == data["localAdmins"], "Fixture/revisi berbeda dari journal; jangan hapus state.")
        else:
            clients = {}
            for product in CLIENTS:
                cid, current = client_record(api, realm, product)
                require(current.get("enabled") is False, "Client awal harus disabled: " + product)
                clients[product] = {"id": cid, "secret": secrets.token_hex(32), "state": secrets.token_hex(32)}
            require(not run(["docker", "ps", "-aq", "--filter", "name=^/identity-portal$"], capture=True),
                    "Portal existing ditemukan; gunakan fixture baru atau journal asli")
            for product in PRODUCTS:
                original = env_path(product).read_text()
                require(settings(original).get("ADMIN_SSO_ENABLED", "0") == "0", "Flag awal harus 0")
                runtime_flag(product, "0")
                product_op(product, "sso-check", data["localAdmins"][product], subject)
                atomic_write(STATE / (product + ".original"), original)
            journal = {"phase": "prepared", "revision": revision, "subject": subject,
                       "accounts": data["localAdmins"], "clients": clients}
            save(journal)
        require(journal["phase"] in ("prepared", "binding", "complete", "rolled-back"), "Journal tidak valid")
        if journal["phase"] == "rolled-back":
            journal["phase"] = "prepared"
            save(journal)
        portal = journal["clients"]["portal"]
        atomic_write(STATE / "portal.env", "PORTAL_CLIENT_SECRET=" + portal["secret"] +
                     "\nPORTAL_STATE_KEY=" + portal["state"] + "\n")
        try:
            configure_clients(api, realm, journal["clients"], True)
            portal_command("build", "portal")
            portal_command("up", "-d", "--no-deps", "--no-build", "--pull", "never", "--wait", "portal")
            # Obtain a real signed OIDC token with MFA before the first irreversible binding.
            browser(args, "verify-staging-subject.mjs")
            verified_step = int(time.time() // 30)
            for product in PRODUCTS:
                product_op(product, "sso-check", data["localAdmins"][product], subject)
            for product in PRODUCTS:
                original = private(STATE / (product + ".original")).read_text()
                path = env_path(product)
                target = set_sso(original, journal["clients"][product])
                require(path.read_text() in (original, target), "Konfigurasi berubah di luar journal: " + product)
                atomic_write(path, target)
                product_op(product, "sso-stage")
                runtime_flag(product, "1")
            journal["phase"] = "binding"
            save(journal)
            for product in PRODUCTS:
                product_op(product, "sso-bind", data["localAdmins"][product], subject)
            # Keycloak rejects OTP reuse. Do not reuse the time step consumed by the subject proof.
            if int(time.time() // 30) <= verified_step:
                time.sleep(max(0, (verified_step + 1) * 30 - time.time() + 1))
            browser(args, "products.e2e.mjs")
            journal["phase"] = "complete"
            save(journal)
            print("LULUS: portal, MFA, empat admin dan regresi login pelanggan pada fixture staging.")
            print("Bukan persetujuan production; gate acceptance.md lainnya tetap diperlukan.")
        except (Exception, SystemExit, KeyboardInterrupt):
            if journal["phase"] == "prepared":
                rollback_before_binding(api, realm, journal)
                print("Konfigurasi staging dikembalikan sebelum binding.")
            else:
                print("Binding mungkin sudah diterapkan. Jangan matikan SSO; ulangi perintah dengan fixture/revisi sama.")
            raise


if __name__ == "__main__":
    try:
        main()
    except (Exception, SystemExit, KeyboardInterrupt) as error:
        # Avoid tracebacks with secrets, URLs containing codes, or command environments.
        print("Integrasi staging belum selesai:", type(error).__name__,
              str(error) if type(error) is RuntimeError else "", file=sys.stderr)
        sys.exit(1)
