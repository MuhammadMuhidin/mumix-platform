import unittest
from unittest.mock import patch
import preflight as p


def document():
    return {"issuer": p.ISSUER,
            "authorization_endpoint": p.ISSUER + "/protocol/openid-connect/auth",
            "token_endpoint": p.ISSUER + "/protocol/openid-connect/token",
            "jwks_uri": p.ISSUER + "/protocol/openid-connect/certs",
            "end_session_endpoint": p.ISSUER + "/protocol/openid-connect/logout",
            "code_challenge_methods_supported": ["S256"],
            "id_token_signing_alg_values_supported": ["RS256"]}


class PreflightTests(unittest.TestCase):
    def test_discovery(self):
        p.discovery_document(document())
        for key in document():
            with self.subTest(key=key):
                doc = document()
                doc.pop(key)
                with self.assertRaises(p.CheckError):
                    p.discovery_document(doc)

    def test_wrong_issuer_and_endpoint(self):
        for field in ("issuer", "token_endpoint", "jwks_uri"):
            doc = document()
            doc[field] = "https://invalid.example"
            with self.assertRaises(p.CheckError):
                p.discovery_document(doc)

    def test_ports(self):
        server = {"8080/tcp": [{"HostIp": "127.0.0.1", "HostPort": "3160"}], "9000/tcp": None}
        p.port_contract(server, {"5432/tcp": None})
        with self.assertRaises(p.CheckError):
            p.port_contract(server, {"5432/tcp": [{"HostIp": "127.0.0.1", "HostPort": "5432"}]})
        with self.assertRaises(p.CheckError):
            p.port_contract({"8080/tcp": [{"HostIp": "0.0.0.0", "HostPort": "3160"}]}, {})

    def test_jwks(self):
        p.signing_keys({"keys": [{"kty":"RSA","use":"sig","alg":"RS256","kid":"id","n":"n","e":"e"}]})
        with self.assertRaises(p.CheckError):
            p.signing_keys({"keys":[]})

    def test_no_redirect(self):
        self.assertIsNone(p.NoRedirect().redirect_request(None, None, 302, "", {}, "https://invalid.example"))

    def test_all_product_egress(self):
        import json
        with patch.object(p, "docker", return_value=json.dumps(document())) as docker:
            for product, container in p.PRODUCT_CONTAINERS.items():
                p.product_egress(product)
                self.assertEqual(docker.call_args.args[:4], ("exec", container, "node", "-e"))

    def test_public_admin_redirect_fails(self):
        import json
        jwks = {"keys": [{"kty":"RSA","use":"sig","alg":"RS256","kid":"id","n":"n","e":"e"}]}
        replies = [(200,json.dumps(document()).encode())]*2 + [(200,json.dumps(jwks).encode()), (404,b""), (302,b"")]
        with patch.object(p, "request", side_effect=replies):
            with self.assertRaises(p.CheckError):
                p.tls_checks()


if __name__ == "__main__":
    unittest.main()
