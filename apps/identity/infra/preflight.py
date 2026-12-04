"""Read-only staging diagnostics. Never enables clients, binds users or prints secrets."""
import argparse
import json
import subprocess
import sys
import urllib.error
import urllib.request

ORIGIN = "https://auth.mumix.biz.id"
ISSUER = ORIGIN + "/realms/mumix-admin"
DISCOVERY = ISSUER + "/.well-known/openid-configuration"
MAX_BODY = 256 * 1024
PRODUCT_CONTAINERS = {"booking": "booking-frontend", "cash": "cash-frontend",
                      "order": "order-frontend", "wedding": "wedding-core"}
USER_AGENT = "MUMIX-Identity-Preflight/1.0"
DENIED = ("/", "/admin/", "/admin/realms/mumix-admin",
          "/realms/master/.well-known/openid-configuration", "/health/ready", "/metrics")


class CheckError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise CheckError(message)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request(url, headers=None, read_body=False):
    # No ambient HTTP proxy, redirects or TLS verification exceptions.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **(headers or {})})
    try:
        response = opener.open(req, timeout=8)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        body = response.read(MAX_BODY + 1) if read_body and response.status == 200 else b""
        require(len(body) <= MAX_BODY, "Respons OIDC terlalu besar")
        return response.status, body


def discovery_document(doc):
    require(isinstance(doc, dict), "Discovery bukan objek")
    expected = {"issuer": ISSUER,
                "authorization_endpoint": ISSUER + "/protocol/openid-connect/auth",
                "token_endpoint": ISSUER + "/protocol/openid-connect/token",
                "jwks_uri": ISSUER + "/protocol/openid-connect/certs",
                "end_session_endpoint": ISSUER + "/protocol/openid-connect/logout"}
    for field, value in expected.items():
        require(doc.get(field) == value, "Discovery tidak cocok: " + field)
    require("S256" in doc.get("code_challenge_methods_supported", []), "PKCE S256 tidak tersedia")
    require("RS256" in doc.get("id_token_signing_alg_values_supported", []), "RS256 tidak tersedia")


def signing_keys(doc):
    require(isinstance(doc, dict) and isinstance(doc.get("keys"), list), "JWKS tidak valid")
    require(any(isinstance(k, dict) and k.get("kty") == "RSA" and k.get("use") == "sig"
                and k.get("alg") == "RS256" and all(isinstance(k.get(f), str) and k[f]
                for f in ("kid", "n", "e")) for k in doc["keys"]), "Kunci RSA RS256 tidak ditemukan")


def docker(*args):
    result = subprocess.run(["docker", *args], capture_output=True, text=True, timeout=20)
    require(result.returncode == 0, "Perintah Docker gagal: " + args[0])
    return result.stdout.strip()


def port_contract(server, database):
    require(isinstance(server, dict) and isinstance(database, dict), "Port mapping tidak valid")
    bindings = [(port, binding) for port, entries in server.items() for binding in entries or []]
    require(bindings == [("8080/tcp", {"HostIp": "127.0.0.1", "HostPort": "3160"})],
            "Identity harus hanya dipublikasikan melalui loopback 3160")
    require(not any(database.values()), "PostgreSQL Identity tidak boleh punya host port")


def local_checks():
    for name in ("identity-server", "identity-postgres"):
        require(docker("inspect", "--format", "{{.State.Health.Status}}", name) == "healthy",
                name + " belum healthy")
        print("OK health " + name)
    ports = [json.loads(docker("inspect", "--format", "{{json .NetworkSettings.Ports}}", name))
             for name in ("identity-server", "identity-postgres")]
    port_contract(*ports)
    print("OK loopback dan isolasi port")


def tls_checks():
    for phase, headers in (("normal", {}), ("forwarded-host", {"X-Forwarded-Host": "invalid.example",
                          "X-Forwarded-Proto": "http", "X-Forwarded-Port": "80",
                          "Forwarded": "host=invalid.example;proto=http"})):
        status, body = request(DISCOVERY, headers, read_body=True)
        if phase == "forwarded-host" and status in (400, 403):
            print("OK manipulasi forwarded header ditolak HTTP " + str(status))
            continue
        require(status == 200, "Discovery HTTPS gagal (" + phase + "): HTTP " + str(status))
        discovery_document(json.loads(body))
    print("OK HTTPS, issuer, endpoint, PKCE dan uji forwarded host")
    status, body = request(ISSUER + "/protocol/openid-connect/certs", read_body=True)
    require(status == 200, "JWKS HTTPS gagal: HTTP " + str(status))
    signing_keys(json.loads(body))
    print("OK JWKS")
    for path in DENIED:
        status, _ = request(ORIGIN + path)
        require(status in (403, 404), "Ingress tidak menolak " + path + " (HTTP " + str(status) + ")")
        print("OK ditolak " + path)


def product_egress(product):
    # Execute read-only Node fetch inside the existing frontend. No secrets, no
    # token grant, no state change. This verifies the container's DNS/TLS path.
    code = """async function main() {
      const response = await fetch('https://auth.mumix.biz.id/realms/mumix-admin/.well-known/openid-configuration',
        {redirect:'error',signal:AbortSignal.timeout(8000)});
      if (!response.ok) process.exit(1);
      const body = await response.text();
      if (body.length > 262144) process.exit(1);
      const doc = JSON.parse(body);
      console.log(JSON.stringify({issuer:doc.issuer, authorization_endpoint:doc.authorization_endpoint,
        token_endpoint:doc.token_endpoint, jwks_uri:doc.jwks_uri, end_session_endpoint:doc.end_session_endpoint,
        code_challenge_methods_supported:doc.code_challenge_methods_supported,
        id_token_signing_alg_values_supported:doc.id_token_signing_alg_values_supported}));
    } main().catch(()=>process.exit(1));"""
    discovery_document(json.loads(docker("exec", PRODUCT_CONTAINERS[product], "node", "-e", code)))
    print("OK egress OIDC " + product)


def booking_egress():
    product_egress("booking")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tls", action="store_true", help="Uji HTTPS melalui DNS staging yang telah diisolasi")
    parser.add_argument("--external", action="store_true", help="Hanya uji HTTPS dari luar ingress operator")
    parser.add_argument("--products", action="store_true", help="Uji egress OIDC seluruh produk")
    parser.add_argument("--booking", action="store_true", help="Uji egress frontend Booking staging")
    parser.add_argument("--staging-approval", choices=["isolated"])
    args = parser.parse_args()
    if args.external and (args.tls or args.booking or args.products):
        parser.error("--external tidak digabung dengan --tls atau --booking")
    if (args.booking or args.products) and not args.tls:
        parser.error("--booking/--products memerlukan --tls")
    if (args.tls or args.external) and args.staging_approval != "isolated":
        parser.error("Pastikan DNS/TLS dan akun staging terisolasi; gunakan --staging-approval isolated")
    try:
        if not args.external:
            local_checks()
        if args.tls or args.external:
            tls_checks()
        if args.products:
            for product in PRODUCT_CONTAINERS:
                product_egress(product)
        elif args.booking:
            booking_egress()
    except CheckError as error:
        print("GAGAL: " + str(error), file=sys.stderr)
        return 1
    except (OSError, ValueError, TypeError, subprocess.TimeoutExpired) as error:
        print("GAGAL: " + type(error).__name__ + "; periksa konektivitas dan konfigurasi", file=sys.stderr)
        return 1
    print("Preflight lulus untuk pemeriksaan yang dipilih; bukan bukti MFA/SSO atau persetujuan produksi.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
