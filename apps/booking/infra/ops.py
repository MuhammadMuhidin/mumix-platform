"""Operate only the Booking Compose project. Never delete volumes or rotate secrets."""
import fcntl
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
STATE = ROOT / ".state" / "booking"
KEYS = ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "RUNTIME_PASSWORD", "MINIO_ROOT_PASSWORD", "STORAGE_PASSWORD", "BOOKING_TOKEN_SECRET")
BUDGETS = tuple(f"{name}_{kind}" for name in ("APP","DB","STORAGE","SCANNER") for kind in ("CPUS","MEMORY"))
def require(ok, message):
    if not ok:
        raise SystemExit(message)
def run(args, **kw):
    return subprocess.run(args, check=True, **kw)
def output(args):
    return subprocess.check_output(args, text=True).strip()
def private(path):
    require(not path.is_symlink() and path.is_file() and path.stat().st_mode & 0o777 == 0o600, f"File privat 0600 diperlukan: {path}")
def write(path, obj):
    temp = path.with_suffix(".tmp")
    require(not temp.exists(), "File sementara lama; inspeksi operator diperlukan.")
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as stream:
        json.dump(obj, stream)
    os.replace(temp, path)
def clean():
    require(not output(["git","status","--porcelain","--untracked-files=normal","--",".","../../infra/deploy","../../Makefile"]), "Checkout Booking harus bersih.")
def schema():
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((ROOT / "db/migrations").glob("*.sql"))}
def verify(public=False):
    url = ("https://booking.mumix.biz.id" if public else f"http://127.0.0.1:{settings['APP_PORT']}") + "/api/health"
    with urllib.request.urlopen(url, timeout=25) as resp:
        require(resp.status == 200 and json.load(resp).get("ok") is True, "Readiness gagal.")
    print("Booking readiness OK")
def image(revision):
    return output(["docker","image","inspect","--format","{{.Id}} {{index .Config.Labels \"org.opencontainers.image.revision\"}}",f"mumix-booking-runtime:{revision}"])
def release():
    clean()
    require(os.environ.get("BOOKING_RELEASE_APPROVAL") == revision, "Persetujuan rilis eksplisit berupa SHA diperlukan.")
    require(os.environ.get("BOOKING_MANUAL_GATES_APPROVAL") == revision, "Audit keamanan, full E2E, recovery/restore, dan acceptance manual belum disetujui.")
    proof = STATE / "verification.json"
    private(proof)
    evidence = json.loads(proof.read_text())
    require(evidence.get("revision")==revision and evidence.get("result")=="pass" and evidence.get("schema")==schema(), "Gate lokal harus lulus untuk SHA dan schema ini.")
def compose(*args, rev=None, **kw):
    e = {k:v for k,v in os.environ.items() if not k.startswith("COMPOSE_")}
    e.update(settings, BOOKING_REVISION=rev or revision, BOOKING_DB_NAME="booking")
    return run(["docker","compose","--env-file","/dev/null","-p","booking","-f","docker-compose.yml","-f","docker-compose.prod.yml",*args], env=e, **kw)
def build():
    clean()
    compose("--profile","provision","build","frontend","migrate")
def start(rev):
    compose("up","-d","--no-deps","--no-build","--wait","--wait-timeout","240","frontend",rev=rev)
    verify()
def admin():
    username = input("Username admin: ").strip()
    require(bool(username), "Username wajib.")
    password = getpass.getpass("Password admin (min 12): ")
    require(12<=len(password)<=256 and password==getpass.getpass("Ulangi password: "), "Password tidak valid.")
    compose("--profile","provision","run","--rm","-T","--no-deps","migrate","scripts/admin.mjs",username,input=password+"\n",text=True)

require(len(sys.argv)==2,"Satu target diperlukan.")
action=sys.argv[1]
require(action in {"config","build","deploy","update","verify","status","restart","rollback","admin","logs","images"},"Target tidak dikenal.")
require(not any(k.startswith("COMPOSE_") for k in os.environ), "Hapus override COMPOSE_*.")
revision=output(["git","rev-parse","HEAD"])
require(re.fullmatch("[a-f0-9]{40}",revision),"SHA tidak valid.")
require(not (ROOT/".state").is_symlink() and not STATE.is_symlink(),"State symlink ditolak.")
os.umask(0o077)
STATE.mkdir(parents=True,exist_ok=True)
require(STATE.stat().st_mode & 0o077 == 0,"Direktori state harus privat.")
with (STATE/"operator.lock").open("a") as lock:
    fcntl.flock(lock,fcntl.LOCK_EX)
    cfg=STATE/"stack.env"
    if action=="config" and not cfg.exists():
        # Refuse to invent new secrets for any existing Booking stack.
        for command in (["docker","ps","-aq"],["docker","volume","ls","-q"]):
            require(not output(command+["--filter","label=com.docker.compose.project=booking"]), "Stack existing: pulihkan konfigurasi asli.")
        fd=os.open(cfg,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:
            for k in KEYS: f.write(k+"="+secrets.token_hex(32)+"\n")
            f.write("APP_ORIGIN=https://booking.mumix.biz.id\nAPP_PORT=3150\n")
            for k in BUDGETS: f.write(k+"=\n")
        raise SystemExit("Isi anggaran CPU/RAM di "+str(cfg)+" lalu ulangi config.")
    private(cfg)
    settings={}
    for line in cfg.read_text().splitlines():
        if not line or line.startswith("#"): continue
        k,sep,v=line.partition("=")
        require(sep and k not in settings and re.fullmatch(r"[A-Za-z0-9:/._-]*",v),"Format konfigurasi salah.")
        settings[k]=v
    require(set(settings)==set(KEYS+BUDGETS+("APP_ORIGIN","APP_PORT")),"Key konfigurasi tidak cocok.")
    require(all(re.fullmatch("[a-f0-9]{64}",settings[k]) for k in KEYS) and len({settings[k] for k in KEYS})==len(KEYS),"Secret harus unik dan hex 32 byte.")
    require(settings["APP_ORIGIN"]=="https://booking.mumix.biz.id","Origin produksi tidak cocok.")
    require(settings["APP_PORT"].isdigit() and 1024<=int(settings["APP_PORT"])<=65535,"Port tidak valid.")
    for k in BUDGETS:
        require(bool(re.fullmatch(r"(?:[0-9]+(?:\.[0-9]+)?)",settings[k])) and float(settings[k])>0 if k.endswith("CPUS") else bool(re.fullmatch(r"[1-9][0-9]*[mMgG]",settings[k])),"Isi anggaran "+k)
    record=STATE/"release.json"
    if record.exists(): private(record)
    prior=json.loads(record.read_text()) if record.exists() else None
    if action=="config":
        compose("--profile","provision","config","--quiet")
    elif action=="build":
        build()
    elif action in ("deploy","update"):
        release()
        require((action=="deploy" and prior is None) or (action=="update" and prior is not None),"Gunakan deploy untuk instalasi baru dan update untuk existing.")
        if prior and prior["schema"]!=schema():
            require(os.environ.get("BOOKING_MIGRATION_BACKUP_APPROVAL")==revision,"Backup terverifikasi dan persetujuan migrasi diperlukan.")
        build()
        compose("up","-d","--no-build","--wait","postgres","minio","scanner")
        compose("--profile","provision","run","--rm","-T","--no-deps","storage-init")
        compose("--profile","provision","run","--rm","-T","--no-deps","migrate")
        start(revision)
        write(record,{"revision":revision,"schema":schema(),"image":image(revision),"previous":{k:prior[k] for k in ("revision","schema","image")} if prior else None})
        print("Rilis internal sehat; bootstrap admin terpisah melalui make admin PRODUCT=booking.")
    elif action=="rollback":
        require(prior and prior.get("previous"),"Tidak ada rilis sebelumnya.")
        old=prior["previous"]
        require(old["schema"]==prior["schema"]==schema(),"Rollback beda schema ditolak; gunakan prosedur restore yang telah diuji.")
        require(image(old["revision"])==old["image"],"Image rollback berbeda.")
        require(os.environ.get("BOOKING_ROLLBACK_APPROVAL")==old["revision"],"Persetujuan rollback berupa SHA diperlukan.")
        start(old["revision"])
        write(record,{**old,"previous":{k:prior[k] for k in ("revision","schema","image")}})
    elif action=="verify":
        verify()
        if os.environ.get("VERIFY_PUBLIC")=="1": verify(True)
    elif action=="restart":
        require(prior,"Tidak ada rilis aktif tercatat.")
        compose("restart","frontend",rev=prior["revision"]); start(prior["revision"])
    elif action=="admin":
        require(prior and prior["revision"]==revision,"Gunakan checkout rilis aktif untuk bootstrap admin.")
        admin()
    elif action=="status":
        compose("ps",rev=prior["revision"] if prior else revision)
    elif action=="images":
        for repo in ("mumix-booking-runtime","mumix-booking-operator"):
            run(["docker","image","ls",repo])
    elif action=="logs":
        compose("logs","--tail","100",rev=prior["revision"] if prior else revision)
