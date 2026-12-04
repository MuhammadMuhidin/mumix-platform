"""Account maintenance through an MFA-protected private Keycloak admin endpoint."""
from getpass import getpass
from http.client import HTTPSConnection
import json
import os
import re
import ssl
import sys
from urllib.parse import urlsplit

REALM = "/admin/realms/mumix-admin"


def reset(action):
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit("Terminal interaktif diperlukan")
    endpoint = urlsplit(os.environ.get("IDENTITY_OPERATOR_ORIGIN", ""))
    if (endpoint.scheme != "https" or not endpoint.hostname or endpoint.username
            or endpoint.password or endpoint.path not in ("", "/")
            or endpoint.query or endpoint.fragment):
        raise SystemExit("IDENTITY_OPERATOR_ORIGIN harus origin HTTPS akses admin privat")
    subject = input("Subject akun Identity: ").strip()
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", subject):
        raise SystemExit("Subject akun tidak valid")
    token = getpass("Token operator berumur pendek: ")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{32,16384}", token):
        raise SystemExit("Token operator tidak valid")
    context = ssl.create_default_context(cafile=os.environ.get("IDENTITY_OPERATOR_CA"))
    account_path = f"{REALM}/users/{subject}"

    def call(method, path, body=None, status=204):
        connection = HTTPSConnection(endpoint.hostname, endpoint.port or 443, context=context, timeout=10)
        try:
            encoded = None if body is None else json.dumps(body).encode()
            connection.request(method, path, body=encoded,
                               headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
            response = connection.getresponse()
            if response.status != status:
                raise SystemExit(f"Keycloak menolak operasi {method} (HTTP {response.status})")
            content = response.read(256 * 1024 + 1)
            if len(content) > 256 * 1024:
                raise SystemExit("Respons operator melebihi batas")
            return json.loads(content) if content else None
        finally:
            connection.close()

    account = call("GET", account_path, status=200)
    if account.get("id") != subject or not isinstance(account.get("enabled"), bool):
        raise SystemExit("Respons akun tidak cocok")
    if input(f"Ketik {action} {subject} untuk konfirmasi: ") != f"{action} {subject}":
        raise SystemExit("Konfirmasi tidak cocok")
    if action == "reset-password":
        password = getpass("Kata sandi sementara (minimal 20 karakter): ")
        if not 20 <= len(password) <= 128 or password != getpass("Ulangi kata sandi sementara: "):
            raise SystemExit("Kata sandi sementara tidak valid")
    actions = set(account.get("requiredActions", []))
    # Revoke existing sessions before changing credentials. Keep the account disabled on
    # a partial failure so it cannot start a session with an unfinished reset.
    call("PUT", account_path, {"enabled": False})
    call("POST", account_path + "/logout")
    if action == "reset-password":
        call("PUT", account_path + "/reset-password", {"type": "password", "value": password, "temporary": True})
        actions.add("UPDATE_PASSWORD")
    else:
        credentials = call("GET", account_path + "/credentials", status=200)
        for credential in credentials:
            if credential["type"] in {"otp", "recovery-authn-codes"}:
                identifier = credential["id"]
                if not re.fullmatch(r"[0-9a-fA-F-]{36}", identifier):
                    raise SystemExit("Identifier kredensial tidak cocok")
                call("DELETE", account_path + "/credentials/" + identifier)
        actions.update({"CONFIGURE_TOTP", "CONFIGURE_RECOVERY_AUTHN_CODES"})
    call("PUT", account_path, {"requiredActions": sorted(actions), "enabled": account["enabled"]})
    print("Kredensial diperbarui dan sesi Identity dicabut.")
