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
EVENTS = {"backup", "restore-test", "disk", "recovery", "weekly", "telegram"}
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


def telegram_text(config_path, message):
    """No free-text log or secret fields allowed; no redirect/proxy/token output."""
    private_file(config_path)
    config = json.loads(config_path.read_text())
    token, chat = config["token"], config["chat_id"]
    if not TOKEN.fullmatch(token) or not CHAT.fullmatch(chat):
        raise ValueError("Invalid Telegram configuration")
    body = urllib.parse.urlencode({"chat_id": chat, "text": message}).encode()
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

def telegram(config_path,row):
    row=validate_event(row)
    telegram_text(config_path,"MUMIX | "+" | ".join(row[k] for k in ("product","action","state","at")))

def notify(root,row):
    state=private_dir(root/"status")
    record(state,row)
    cfg=root/"telegram.json"
    if not cfg.is_file() or row["action"]=="telegram":
        return
    bad={"failed","deferred","warning"}
    # Track actual delivery separately from job state. A failed Telegram request
    # must not suppress the next retry, and frequent failed jobs must not reset
    # the 24-hour reminder window.
    sent_dir=private_dir(root/"telegram-delivered")
    sent=sent_dir/(row["product"]+"-"+row["action"]+".json")
    last=None
    if sent.exists() or sent.is_symlink():
        private_file(sent)
        last=validate_event(json.loads(sent.read_text()))
        if last["product"]!=row["product"] or last["action"]!=row["action"]:
            raise ValueError("Telegram delivery identity mismatch")
    changed=last is None or last["state"]!=row["state"]
    stale=last is not None and datetime.datetime.fromisoformat(row["at"])-datetime.datetime.fromisoformat(last["at"])>=datetime.timedelta(hours=24)
    should_send=(row["state"] in bad and (changed or stale)) or (row["state"]=="ok" and last and last["state"] in bad)
    if should_send:
        try:
            telegram(cfg,row if row["state"]!="ok" else event(row["product"],row["action"],"recovered"))
            atomic_json(sent,row)
        except (Exception,SystemExit):
            record(state,event("platform","telegram","warning"))

def telegram_summary(root,rows):
    cfg=root/"telegram.json"
    if not cfg.is_file():
        return
    lines=["MUMIX backup weekly status"]
    for row in rows:
        row=validate_event(row)
        lines.append(" | ".join(row[k] for k in ("product","action","state","at")))
    try:
        telegram_text(cfg,"\n".join(lines)[:3500])
    except (Exception,SystemExit):
        record(private_dir(root/"status"),event("platform","telegram","warning"))
