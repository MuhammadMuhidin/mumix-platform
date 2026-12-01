"""Platform job scheduling. Never substitutes full downtime for read-only daily jobs."""
import datetime as dt
import json
import os
import subprocess
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

from archive import PRODUCTS, private_dir, private_file
from jobs import run_serial, serial_lock, Retryable, Overloaded
from monitoring import event, record, status, notify, telegram_summary
from operation import restore_test, root_paths
from catalog import load, timestamp

ROOT = Path(__file__).resolve().parents[2]
# Activation is blocked until product adapters implement and pass server-enforced
# read-only maintenance. A configuration value cannot manufacture this capability.
READ_ONLY_PRODUCTS = frozenset()
JAKARTA = ZoneInfo("Asia/Jakarta")

def config():
    root = private_dir(Path.home()/".mumix-backup")
    path = root/"platform.json"
    private_file(path)
    values = json.loads(path.read_text())
    products = values["products"]
    if (not isinstance(products,list) or not products or len(set(products))!=len(products)
            or any(p not in PRODUCTS for p in products) or values["checkout"]!=str(ROOT)):
        raise ValueError("Invalid platform backup configuration")
    return root,products

def overload():
    cpu = len(os.sched_getaffinity(0)) if hasattr(os,"sched_getaffinity") else os.cpu_count() or 1
    if os.getloadavg()[0] > cpu * .8:
        raise Overloaded("Host load is above scheduling budget")
    memory = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        name,_,rest=line.partition(":")
        memory[name]=int(rest.split()[0]) if rest.split() else 0
    if memory.get("MemAvailable",0) < max(512*1024,int(memory.get("MemTotal",0)*.15)):
        raise Overloaded("Host available memory too low")

def sunday_backup_ready(product):
    _,key,destination,_=root_paths(product)
    current=dt.datetime.now(JAKARTA)
    sunday=current.date()-dt.timedelta(days=(current.weekday()+1)%7)
    start=dt.datetime.combine(sunday,dt.time(2),JAKARTA)
    rows=load(product,key,destination)["entries"]
    end=start+dt.timedelta(days=1)
    eligible=[r for r in rows if r["verified"] and r["kind"]=="daily" and start<=timestamp(r["created"])<end]
    if not eligible:
        raise Retryable("Weekly restore requires successful Sunday backup")
    return max(eligible,key=lambda r:timestamp(r["created"]))["archive"]

def daily(product):
    overload()
    if product not in READ_ONLY_PRODUCTS:
        raise ValueError("Read-only maintenance adapter not accepted")
    # Reserved for accepted native backup operation. Do not use backup-full here.
    subprocess.run(["make","backup-readonly","PRODUCT="+product],cwd=ROOT,check=True,
                   env={**os.environ,"MUMIX_BACKUP_SCHEDULED":"1"},timeout=14400)

def weekly(product):
    overload()
    restore_test(product,sunday_backup_ready(product),daily_only=True)

def main(action):
    if action not in ("daily","weekly"):
        raise ValueError("Unknown scheduler action")
    root,products=config()
    state=private_dir(root/"status")
    with serial_lock(root/"scheduler.lock"):
        results=run_serial(products,daily if action=="daily" else weekly)
        for p,r in results.items():
            row=event(p,"backup" if action=="daily" else "restore-test",r["state"])
            notify(root,row)
        if action=="weekly":
            telegram_summary(root,status(state))
        print(json.dumps(results,sort_keys=True))
        return 0 if all(r["state"]=="ok" for r in results.values()) else 1

if __name__=="__main__":
    try:
        sys.exit(main(sys.argv[1] if len(sys.argv)==2 else ""))
    except (Exception,SystemExit) as exc:
        # Never write raw Docker/HTTP errors containing credentials to journal.
        print("Scheduled backup job unavailable or failed.",file=sys.stderr)
        sys.exit(1)
