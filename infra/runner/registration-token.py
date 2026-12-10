"""Host-only GitHub registration token exchange. Never source the dotenv file."""
import json
import os
from pathlib import Path
import re
import stat
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

URL = "https://api.github.com/repos/MuhammadMuhidin/mumix-platform/actions/runners/registration-token"
PAT = re.compile(r"github_pat_[A-Za-z0-9_]{10,240}")
REGISTRATION = re.compile(r"[A-Za-z0-9_-]{10,256}")


class ConfigError(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_pat(path):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                    or stat.S_IMODE(info.st_mode) != 0o600 or info.st_nlink != 1):
                raise ConfigError(".env wajib file reguler milik operator, mode 0600, tanpa link.")
            raw = stream.read(4097)
    except OSError:
        raise ConfigError("Buat infra/runner/.env dengan GITHUB_PAT dan chmod 600.") from None
    if len(raw) > 4096:
        raise ConfigError(".env terlalu besar.")
    try:
        lines = raw.decode("ascii").splitlines()
    except UnicodeError:
        raise ConfigError("Format .env tidak valid.") from None
    values = [line.strip() for line in lines if line.strip() and not line.lstrip().startswith("#")]
    if len(values) != 1 or not values[0].startswith("GITHUB_PAT="):
        raise ConfigError(".env harus berisi tepat satu GITHUB_PAT=github_pat_... tanpa tanda kutip.")
    pat = values[0].partition("=")[2]
    if not PAT.fullmatch(pat):
        raise ConfigError("GITHUB_PAT bukan fine-grained PAT yang valid.")
    return pat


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
