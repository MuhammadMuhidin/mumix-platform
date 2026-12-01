"""Minimal sanitized operator status and Telegram notification transport."""
import datetime
import json
import os
import re
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from archive import private_dir, private_file, sync_dir

PRODUCTS = {"cash", "wedding", "order", "booking"}
EVENTS = {"backup", "restore-test", "disk", "recovery", "weekly"}
STATES = {"ok", "failed", "deferred", "warning", "recovered"}
TOKEN = re.compile(r"[0-9]{5,20}:[A-Za-z0-9_-]{20,100}")
CHAT = re.compile(r"-?[0-9]{1,20}")


def event(product, action, state):
    if product not in PRODUCTS | {"platform"} or action not in EVENTS or state not in STATES:
        raise ValueError("Invalid status event")
    return {"product": product, "action": action, "state": state,
            "at": datetime.datetime.now(datetime.timezone.utc).isoformat()}


def validate_event(row):
    if set(row) != {"product", "action", "state", "at"}:
        raise ValueError("Unexpected status fields")
    event(row["product"], row["action"], row["state"])
    if datetime.datetime.fromisoformat(row["at"]).tzinfo is None:
        raise ValueError("Status must include timezone")
    return row


def atomic_json(path, value):
    private_dir(path.parent)
    if path.exists() or path.is_symlink():
        private_file(path)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            os.fchmod(stream.fileno(), 0o600)
            json.dump(value, stream, sort_keys=True)
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(temp, path)
            sync_dir(path.parent)
        finally:
            temp.unlink(missing_ok=True)


def record(directory, row):
    row = validate_event(row)
    atomic_json(directory / (row["product"] + "-" + row["action"] + ".json"), row)


def status(directory):
    private_dir(directory)
    rows = []
    for product in sorted(PRODUCTS | {"platform"}):
        for action in sorted(EVENTS):
            path = directory / (product + "-" + action + ".json")
            if path.exists() or path.is_symlink():
                private_file(path)
                row = validate_event(json.loads(path.read_text()))
                if row["product"] != product or row["action"] != action:
                    raise ValueError("Status identity mismatch")
                rows.append(row)
    return rows


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def telegram(config_path, row):
    """No free-text log or secret fields allowed; no redirect/proxy/token output."""
    private_file(config_path)
    config = json.loads(config_path.read_text())
    token, chat = config["token"], config["chat_id"]
    if not TOKEN.fullmatch(token) or not CHAT.fullmatch(chat):
        raise ValueError("Invalid Telegram configuration")
    row = validate_event(row)
    body = urllib.parse.urlencode({"chat_id": chat,
        "text": "MUMIX | " + row["product"] + " | " + row["action"] + " | " + row["state"] + " | " + row["at"]}).encode()
    request = urllib.request.Request("https://api.telegram.org/bot" + token + "/sendMessage",
                                     data=body, method="POST")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with opener.open(request, timeout=15) as response:
            result = json.loads(response.read(65536))
        if result.get("ok") is not True:
            raise ValueError("Telegram rejected notification")
    except (OSError, ValueError, urllib.error.URLError):
        # Request URL includes bot token. Never propagate underlying exception.
        raise RuntimeError("Telegram notification failed") from None
