"""Authenticated local catalog; all mutations occur under global serial lock."""
import datetime as dt
import hashlib
import hmac
import json
import os
import re
from archive import private_dir, private_file, digest, open_verified
from monitoring import atomic_json
from retention import Entry, expired

NAME = re.compile(r"[0-9a-f]{64}\.gpg")

def now():
    return dt.datetime.now(dt.timezone.utc)

def stamp():
    return now().isoformat()

def timestamp(value):
    t = dt.datetime.fromisoformat(value)
    if t.tzinfo is None:
        raise ValueError("Catalog requires timezone")
    return t

def signature(key, body):
    private_file(key)
    secret = bytes.fromhex(key.read_text().strip())
    if len(secret) != 32:
        raise ValueError("Invalid backup key")
    data = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    return hmac.new(secret, b"mumix-catalog-v1\0" + data, hashlib.sha256).hexdigest()

def validate(product, body):
    if set(body) != {"version","product","entries"} or body["version"] != 1 or body["product"] != product or not isinstance(body["entries"],list):
        raise ValueError("Catalog identity mismatch")
    seen = set()
    for r in body["entries"]:
        required = {"archive","created","kind","revision","size","verified","pinned","restore","restore_at"}
        if set(r) not in (required, required | {"last_restore_ok_at"}):
            raise ValueError("Invalid catalog record")
        if not NAME.fullmatch(r["archive"]) or r["archive"] in seen or r["kind"] not in {"daily","manual","pre-migration"}:
            raise ValueError("Invalid archive identity")
        seen.add(r["archive"])
        timestamp(r["created"])
        if not re.fullmatch(r"[0-9a-f]{40}",r["revision"]) or type(r["size"]) is not int or r["size"] <= 0:
            raise ValueError("Invalid catalog metadata")
        if type(r["verified"]) is not bool or type(r["pinned"]) is not bool or r["restore"] not in {"none","ok","failed"}:
            raise ValueError("Invalid status")
        if r["restore_at"] is not None:
            timestamp(r["restore_at"])
        elif r["restore"] != "none":
            raise ValueError("Missing restore timestamp")
        last_ok = r.get("last_restore_ok_at")
        if last_ok is not None and (r["restore_at"] is None or timestamp(last_ok) > timestamp(r["restore_at"])):
            raise ValueError("Invalid successful restore timestamp")
    return body

def load(product,key,destination):
    private_dir(destination)
    path = destination/"catalog.json"
    if not path.exists() and not path.is_symlink():
        return {"version":1,"product":product,"entries":[]}
    private_file(path)
    value = json.loads(path.read_text())
    if set(value) != {"body","mac"} or not hmac.compare_digest(value["mac"],signature(key,value["body"])):
        raise ValueError("Catalog authentication failed")
    return validate(product,value["body"])

def save(product,key,destination,body):
    validate(product,body)
    atomic_json(destination/"catalog.json",{"body":body,"mac":signature(key,body)})

def register(product,key,destination,archive,workspace=None):
    if archive.parent != destination or not NAME.fullmatch(archive.name):
        raise ValueError("Wrong product archive directory")
    with open_verified(archive,key,workspace if workspace is not None else destination,product) as (_,manifest):
        meta = manifest["metadata"]
        row = {"archive":archive.name,"created":meta["created_at"],"kind":meta["kind"],
               "revision":meta["revision"],"size":archive.stat().st_size,"verified":True,
               "pinned":False,"restore":"none","restore_at":None,"last_restore_ok_at":None}
        if timestamp(row["created"]) > now():
            raise ValueError("Future archive timestamp")
    body=load(product,key,destination)
    body["entries"].append(row)
    save(product,key,destination,body)
    return row

def cleanup(product,key,destination,new_verified,current_time=None):
    body=load(product,key,destination)
    rows=body["entries"]
    fresh=next((r for r in rows if r["archive"]==new_verified and r["verified"]),None)
    if fresh is None:
        raise ValueError("Retention requires newly authenticated archive")
    path=destination/new_verified
    private_file(path)
    if digest(path)!=path.stem:
        raise ValueError("New archive changed before retention")
    def last_success(r):
        return r.get("last_restore_ok_at") or (r["restore_at"] if r["restore"]=="ok" else None)
    restored=[r for r in rows if r["verified"] and last_success(r)]
    last=max(restored,key=lambda r:timestamp(last_success(r)))["archive"] if restored else None
    entries=[Entry(r["archive"],timestamp(r["created"]),r["kind"],r["verified"],
                   r["pinned"] or r["archive"]==last) for r in rows]
    removed=[]
    for name in expired(entries,current_time or now(),new_verified):
        path=destination/name
        if not path.exists() or path.is_symlink():
            continue
        private_file(path)
        if digest(path)!=path.stem:
            continue
        body["entries"]=[r for r in body["entries"] if r["archive"]!=name]
        # Crash here leaves an orphan, not loss of a catalogued recovery point.
        save(product,key,destination,body)
        path.unlink()
        removed.append(name)
    return removed

def select(product,key,destination,archive_name=None,daily_only=False):
    body=load(product,key,destination)
    rows=[r for r in body["entries"] if r["verified"] and
          (not daily_only or r["kind"]=="daily") and (archive_name is None or r["archive"]==archive_name)]
    if not rows:
        raise ValueError("No eligible verified archive")
    row=max(rows,key=lambda r:timestamp(r["created"]))
    path=destination/row["archive"]
    private_file(path)
    if digest(path)!=path.stem:
        row.update(verified=False,restore="failed",restore_at=stamp())
        save(product,key,destination,body)
        quarantine=private_dir(destination/"quarantine")
        os.link(path,quarantine/path.name,follow_symlinks=False)
        path.unlink()
        raise ValueError("Corrupt archive preserved in quarantine")
    return path

def record_restore(product,key,destination,archive,result):
    if result not in ("ok","failed"):
        raise ValueError("Invalid restore result")
    body=load(product,key,destination)
    row=next((r for r in body["entries"] if r["archive"]==archive),None)
    if row is None:
        raise ValueError("Restore archive not catalogued")
    old_success = row.get("last_restore_ok_at") or (row["restore_at"] if row["restore"] == "ok" else None)
    at = stamp()
    row.update(restore=result,restore_at=at,last_restore_ok_at=at if result == "ok" else old_success)
    save(product,key,destination,body)
