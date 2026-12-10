"""Host-only GitHub registration token exchange. Never source the dotenv file."""
import json
from pathlib import Path
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
from runner_config import ConfigError, read_config

URL = "https://api.github.com/repos/MuhammadMuhidin/mumix-platform/actions/runners/registration-token"
REGISTRATION = re.compile(r"[A-Za-z0-9_-]{10,256}")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_pat(path):
    return read_config(path)["GITHUB_PAT"]


def registration_token(pat, opener=None):
    # HTTPS with default certificate verification, no redirects or environment proxies.
    opener = opener or build_opener(ProxyHandler({}), NoRedirect())
    request = Request(URL, method="POST", data=b"", headers={
        "Authorization": "Bearer " + pat,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "mumix-ci-runner",
    })
    try:
        with opener.open(request, timeout=30) as response:
            if response.status != 201:
                raise ConfigError("GitHub tidak mengembalikan status 201.")
            payload = json.loads(response.read(65537))
        token = payload.get("token") if isinstance(payload, dict) else None
        if not isinstance(token, str) or not REGISTRATION.fullmatch(token) or token == pat:
            raise ConfigError("Respons registration token GitHub tidak valid.")
        return token
    except HTTPError as error:
        raise ConfigError(f"GitHub API HTTP {error.code}: periksa PAT, masa berlaku dan izin Administration (write).") from None
    except (URLError, OSError, ValueError, RecursionError):
        raise ConfigError("Gagal meminta registration token; periksa koneksi HTTPS ke GitHub.") from None


def main():
    try:
        print(registration_token(read_pat(Path(__file__).resolve().with_name(".env"))))
    except ConfigError as error:
        print(f"Runner: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
