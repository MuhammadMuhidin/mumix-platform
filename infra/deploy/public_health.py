"""Canonical HTTPS readiness and homepage verification for production products."""
import argparse
import json
import re
import subprocess

HEALTH = {
    "landing": ("www", "/healthz", None),
    "order": ("order", "/api/health/ready", ("status", "ok")),
    "booking": ("booking", "/api/health/ready", ("ok", True)),
    "kos": ("kos", "/api/health/ready", ("ok", True)),
    "laundry": ("laundry", "/api/health/ready", ("ok", True)),
    "absen": ("absen", "/api/health/ready", ("ok", True)),
    "cash": ("cash", "/api/health/ready", ("status", "ok")),
}
ERRORS = {5: "resolusi proxy gagal", 6: "resolusi DNS gagal",
          7: "koneksi gagal", 28: "koneksi/respons timeout",
          35: "koneksi TLS gagal", 60: "verifikasi sertifikat TLS gagal"}


def internal_probe(product):
    """Use one fail-closed in-container readiness contract, preserving legacy payloads."""
    _, route, expected = HEALTH[product]
    if expected is None:
        raise ValueError("Landing uses its own static readiness probe.")
    key, value = expected
    return (
        f"fetch('http://127.0.0.1:3000{route}', "
        "{redirect:'manual',signal:AbortSignal.timeout(25000)})"
        ".then(async r=>{if(r.status!==200){console.error('Readiness HTTP '+r.status);"
        "process.exitCode=1;return;}const p=await r.json();"
        f"if(p?.{key}!=={json.dumps(value, separators=(',', ':'))})"
        "{console.error('Readiness: respons health tidak valid');process.exitCode=1;}})"
        ".catch(()=>{console.error('Readiness: koneksi atau respons health gagal');process.exitCode=1;})"
    )


def probe(product, *, homepage=False, run=None):
    domain, route, expected = HEALTH[product]
    if homepage:
        route, expected = "/", None
    url = f"https://{domain}.mumix.biz.id{route}"
    args = ["curl", "--disable", "--proto", "=https", "--silent", "--show-error",
            "--max-time", "15", "--header", "Cache-Control: no-cache"]
    if expected is None:
        args.extend(["--output", "/dev/null", "--write-out", "%{http_code}"])
    else:
        args.extend(["--max-filesize", "1048576", "--write-out", "\n%{http_code}"])
    try:
        result = (run or subprocess.run)(args + [url], capture_output=True, text=True,
                                        encoding="utf-8", errors="replace", timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        return {"url": url, "ok": False, "http": None, "reason": "curl tidak tersedia atau timeout"}
    if result.returncode:
        return {"url": url, "ok": False, "http": None,
                "reason": ERRORS.get(result.returncode, f"curl exit {result.returncode}")}
    if expected is None:
        status, body = result.stdout.strip(), ""
    else:
        body, separator, status = result.stdout.rpartition("\n")
        if not separator:
            status = ""
    if not re.fullmatch(r"[0-9]{3}", status):
        return {"url": url, "ok": False, "http": None, "reason": "HTTP tidak valid"}
    if status != "200":
        return {"url": url, "ok": False, "http": status, "reason": "HTTP " + status}
    if expected is not None:
        key, value = expected
        try:
            payload = json.loads(body)
        except ValueError:
            payload = None
        actual = payload.get(key) if isinstance(payload, dict) else None
        if type(actual) is not type(value) or actual != value:
            return {"url": url, "ok": False, "http": status, "reason": "respons health tidak valid"}
    return {"url": url, "ok": True, "http": status}


def verify(product):
    for homepage in (False, True):
        result = probe(product, homepage=homepage)
        if not result["ok"]:
            raise SystemExit(f'{result["url"]}: {result["reason"]}.')
        print(result["url"] + " HTTP 200")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", choices=tuple(HEALTH))
    verify(parser.parse_args().product)
