"""Prepare all four confidential SSO clients for a disposable staging fixture.

Reads existing Keycloak configuration through a private loopback HTTPS admin
endpoint. Generates a new private bundle; never changes the real product .env,
binds an account, enables a client, or approves production.
"""
import argparse
from getpass import getpass
from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import re
import secrets
import ssl
import sys
from urllib.parse import urlencode, urlsplit

PRODUCTS = ("booking", "cash", "order", "wedding")
REALM = "/admin/realms/mumix-admin"
MAX_BODY = 2 * 1024 * 1024
UUID = re.compile(r"[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}")
SECRET = re.compile(r"[A-Za-z0-9_-]{32,256}")


def require(value, message):
    if not value:
        raise SystemExit(message)


def validate_client(actual, expected, product):
    for key in ("clientId", "protocol", "publicClient", "standardFlowEnabled",
                "directAccessGrantsEnabled", "implicitFlowEnabled",
                "serviceAccountsEnabled", "fullScopeAllowed", "redirectUris", "webOrigins"):
        require(actual.get(key) == expected.get(key), product + ": client drift pada " + key)
    require(actual.get("enabled") is False, product + ": client harus nonaktif saat persiapan")
    require(actual.get("clientAuthenticatorType") == "client-secret",
            product + ": client authentication tidak cocok")
    for key, value in expected["attributes"].items():
        require(actual.get("attributes", {}).get(key) == value, product + ": attribute drift " + key)
    for mapper in expected["protocolMappers"]:
        matches = [m for m in actual.get("protocolMappers", []) if m.get("protocolMapper") == mapper["protocolMapper"]]
        require(len(matches) == 1, product + ": mapper tidak unik")
        require(all(matches[0].get("config", {}).get(k) == v for k,v in mapper["config"].items()),
                product + ": mapper claim berbeda")


def validate_scope(rows, product):
    require(isinstance(rows, list) and {r.get("name") for r in rows} == {product + "-admin"},
            product + ": role scope bukan satu role produk")


def client_bundle(api, realm):
    result = {}
    used = set()
    for product in PRODUCTS:
        name = "mumix-" + product
        expected = next(c for c in realm["clients"] if c["clientId"] == name)
        rows = api("/clients?" + urlencode({"clientId": name}))
        matches = [c for c in rows if c.get("clientId") == name]
        require(len(matches) == 1, name + ": client tidak unik")
        cid = matches[0].get("id", "")
        require(UUID.fullmatch(cid), name + ": client ID tidak valid")
        path = "/clients/" + cid
        validate_client(api(path), expected, product)
        validate_scope(api(path + "/scope-mappings/realm"), product)
        secret = api(path + "/client-secret").get("value", "")
        require(SECRET.fullmatch(secret) and secret not in used,
                name + ": client secret tidak valid atau dipakai ulang")
        used.add(secret)
        result[product] = {"client_id": cid, "secret": secret, "state": secrets.token_hex(32)}
    return result


def write_bundle(destination, clients):
    require(destination.is_absolute() and not destination.exists() and not destination.is_symlink(),
            "Gunakan direktori absolut baru untuk bundle staging")
    destination.mkdir(mode=0o700)
    for product, record in clients.items():
        file = destination / (product + ".env")
        fd = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write("ADMIN_SSO_ENABLED=0\nADMIN_SSO_CLIENT_SECRET=" + record["secret"]
                    + "\nADMIN_SSO_STATE_KEY=" + record["state"] + "\n")
            f.flush()
            os.fsync(f.fileno())
    print("Bundle konfigurasi staging privat:", destination)
    print("Keempat client tervalidasi. Flag tetap 0; belum ada binding/aktivasi.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True, help="HTTPS admin loopback staging")
    parser.add_argument("--ca", required=True, help="CA privat staging")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    require(os.environ.get("IDENTITY_TEST_ONLY") == "disposable",
            "Hanya untuk staging disposable; jangan jalankan di VPS produksi")
    require(sys.stdin.isatty() and sys.stderr.isatty(), "Terminal interaktif diperlukan")
    endpoint = urlsplit(args.origin)
    require(endpoint.scheme == "https" and endpoint.hostname in ("localhost", "127.0.0.1", "::1")
            and not endpoint.username and not endpoint.password and endpoint.path in ("", "/")
            and not endpoint.query and not endpoint.fragment, "Origin admin harus HTTPS loopback")
    require(input("Ketik STAGING DISPOSABLE untuk konfirmasi: ") == "STAGING DISPOSABLE",
            "Konfirmasi tidak cocok")
    token = getpass("Token operator staging berumur pendek: ")
    require(re.fullmatch(r"[A-Za-z0-9_.-]{32,16384}", token), "Token operator tidak valid")
    context = ssl.create_default_context(cafile=args.ca)

    def api(path):
        connection = HTTPSConnection(endpoint.hostname, endpoint.port or 443, context=context, timeout=15)
        try:
            connection.request("GET", REALM + path, headers={"Authorization": "Bearer " + token,
                               "Accept": "application/json", "User-Agent": "MUMIX-SSO-Staging/1.0"})
            response = connection.getresponse()
            require(response.status == 200, "Admin staging menolak request HTTP " + str(response.status))
            data = response.read(MAX_BODY + 1)
            require(len(data) <= MAX_BODY, "Respons admin terlalu besar")
            return json.loads(data)
        finally:
            connection.close()

    realm = json.loads((Path(__file__).resolve().parents[1] / "realm/mumix-admin-realm.json").read_text())
    write_bundle(args.output, client_bundle(api, realm))


if __name__ == "__main__":
    main()
