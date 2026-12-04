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
import urllib.error

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".state" / "booking"
KEYS = ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "RUNTIME_PASSWORD", "MINIO_ROOT_PASSWORD", "STORAGE_PASSWORD", "BOOKING_TOKEN_SECRET")
BUDGETS = tuple(f"{name}_{kind}" for name in ("APP","DB","STORAGE","SCANNER") for kind in ("CPUS","MEMORY"))
RESOURCE_ALIASES = {f"{name}_{kind}": f"{old}_{kind}" for name, old in
                    (("FRONTEND","APP"),("POSTGRES","DB"),("MINIO","STORAGE"))
                    for kind in ("CPUS","MEMORY")}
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
    require(not temp.exists() and not temp.is_symlink(), "File sementara lama; inspeksi operator diperlukan.")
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
def compose(*args, rev=None, **kw):
    e = {k:v for k,v in os.environ.items() if not k.startswith("COMPOSE_") and k not in RESOURCE_ALIASES}
    for k in ('ADMIN_SSO_ENABLED','ADMIN_SSO_CLIENT_SECRET','ADMIN_SSO_STATE_KEY'): e.pop(k,None)
    e.update(settings, BOOKING_REVISION=rev or revision, BOOKING_DB_NAME="booking", WHATSAPP_NUMBER=settings.get("WHATSAPP_NUMBER",""))
    return run(["docker","compose","--env-file","/dev/null","-p","booking","-f","docker-compose.yml","-f","docker-compose.prod.yml",*args], env=e, **kw)
def validate_mounts(model):
    mounts=model["services"]["frontend"].get("tmpfs",[])
    require(isinstance(mounts,list) and all(isinstance(m,str) and m.startswith("/") for m in mounts),
            "Konfigurasi tmpfs frontend tidak valid: target mount harus absolut.")

def validate_compose():
    # Capture the expanded model without printing credentials.
    validate_mounts(json.loads(capture("--profile","provision","config","--format","json")))

def build():
    clean()
    validate_compose()
    compose("--profile","provision","build","frontend","migrate")
def capture(*args, rev=None):
    return compose(*args, rev=rev, capture_output=True, text=True).stdout.strip()

def sql(query, rev=None):
    # Local socket, read-only metadata query; no password in argv or output.
    return capture("exec","-T","postgres","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","booking","-c",query,rev=rev)

def applied_schema(rev=None):
    if sql("SELECT to_regclass('public.schema_migrations') IS NOT NULL",rev)=="f":
        return {}
    value=json.loads(sql("SELECT COALESCE(json_object_agg(name,sha),'{}'::json) FROM public.schema_migrations",rev))
    require(isinstance(value,dict),"Histori migrasi tidak valid.")
    return value

def check_prefix(applied, expected):
    names=list(expected)
    require(set(applied)==set(names[:len(applied)]) and all(expected.get(k)==v for k,v in applied.items()),
            "Histori migrasi bukan prefix checksum checkout. Investigasi database; jangan hapus volume.")

def checked_image(rev):
    info=image(rev)
    parts=info.split()
    require(len(parts)==2 and parts[1]==rev and re.fullmatch(r"sha256:[a-f0-9]{64}",parts[0]),"Identitas image Booking tidak valid.")
    return info

def verify_release(record):
    require(applied_schema(record["revision"])==record["schema"],"Schema database berbeda dari rilis.")
    require(checked_image(record["revision"])==record["image"],"Image rilis berbeda.")
    container=capture("ps","--status","running","-q","frontend",rev=record["revision"])
    require(bool(re.fullmatch(r"[a-f0-9]{12,64}",container)),"Frontend rilis tidak berjalan.")
    require(output(["docker","inspect","--format","{{.Image}}",container])==record["image"].split()[0],"Container menjalankan image berbeda.")
    verify()

def start(record):
    try:
        compose("up","-d","--no-deps","--no-build","--wait","--wait-timeout","240","frontend",rev=record["revision"])
        verify_release(record)
    except (Exception,SystemExit):
        compose("stop","frontend",rev=record["revision"])
        raise

def admin(rev=None):
    count=sql("SELECT count(*) FROM public.accounts WHERE role='admin'",rev)
    require(count in ("0","1"),"Jumlah admin tidak valid; investigasi akun existing.")
    if count=="1":
        print("Admin Booking sudah tersedia; tidak direset.")
        return
    username = input("Username admin Booking: ").strip()
    require(0<len(username)<=150,"Username tidak valid.")
    password = getpass.getpass("Password admin (min 15): ")
    require(15<=len(password)<=128 and password==getpass.getpass("Ulangi password: "), "Password tidak valid.")
    compose("--profile","provision","run","--rm","-T","--no-deps","migrate","scripts/admin.mjs",username,input=password+"\n",text=True,rev=rev)

def reset_admin_password(rev):
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit("Reset memerlukan terminal interaktif.")
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            identity = input("Username Admin: ").strip().lower()
            password = getpass.getpass("Password baru (minimal 15 karakter): ")
            confirm = getpass.getpass("Ulangi password: ")
        except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
            raise SystemExit("Reset dibatalkan.") from None
    if not identity or not 15 <= len(password) <= 128 or password != confirm:
        raise SystemExit("Kredensial atau konfirmasi password tidak valid.")
    require(len(identity)<=150, "Username tidak valid.")
    compose("--profile","provision","run","--rm","-T","--no-deps","--pull","never","migrate",
            "scripts/admin.mjs",identity,"reset-password",input=password+"\n",text=True,rev=rev)


def read_record(path):
    if path.exists() or path.is_symlink():
        private(path)
        return json.loads(path.read_text())
    return None

def pending_compatible(pending,rev,action,expected):
    require(pending["action"]==action and pending["schema"]==expected,"Rollout pending berbeda aksi/schema. Pulihkan revisi pending; jangan hapus state.")
    require(bool(re.fullmatch(r"[a-f0-9]{40}",pending["revision"])),"SHA pending tidak valid.")
    if pending["revision"]!=rev:
        run(["git","merge-base","--is-ancestor",pending["revision"],rev])

def rollout(action, prior, pending, record_path, pending_path):
    clean()
    expected=schema()
    require((action=="deploy" and prior is None) or (action=="update" and prior is not None),"Gunakan deploy untuk instalasi baru dan update untuk existing.")
    if pending:
        pending_compatible(pending,revision,action,expected)
    if prior and not pending:
        verify_release(prior)
        if prior["revision"]==revision:
            print("Revisi Booking sudah aktif dan sehat.")
            return
    if prior and prior["schema"]!=expected:
        # A schema-changing update retains the existing explicit backup safeguard.
        require(os.environ.get("BOOKING_MIGRATION_BACKUP_APPROVAL")==revision,"Backup terverifikasi dan persetujuan migrasi diperlukan (BOOKING_MIGRATION_BACKUP_APPROVAL=SHA).")
    build()
    runtime=checked_image(revision)
    run(["docker","network","inspect","proxy"],stdout=subprocess.DEVNULL)
    write(pending_path,{"revision":revision,"action":action,"schema":expected})
    compose("up","-d","--no-build","--wait","postgres","minio","scanner")
    applied=applied_schema()
    check_prefix(applied,expected)
    if prior:
        require(all(applied.get(k)==v for k,v in prior["schema"].items()),"Histori rilis aktif hilang atau berubah; investigasi database.")
        if not pending:
            require(applied==prior["schema"],"Database berubah sejak rilis aktif.")
    # Stop the old frontend before provisioning or migrating, including retry.
    compose("stop","frontend")
    compose("--profile","provision","run","--rm","-T","--no-deps","storage-init")
    compose("--profile","provision","run","--rm","-T","--no-deps","migrate")
    require(applied_schema()==expected,"Histori migrasi tidak sama dengan checkout.")
    admin(revision)
    current={"revision":revision,"schema":expected,"image":runtime}
    start(current)
    write(record_path,{**current,"previous":{k:prior[k] for k in ("revision","schema","image")} if prior else None})
    pending_path.unlink()
    print("Booking release ready:",revision)

def main():
    global revision,settings
    os.chdir(ROOT)
    require(len(sys.argv)==2,"Satu target diperlukan.")
    action=sys.argv[1]
    require(action in {"config","build","deploy","update","resources","verify","status","restart","rollback","admin","reset-password","logs","images","sso-stage","sso-check","sso-bind"},"Target tidak dikenal.")
    require(not any(k.startswith("COMPOSE_") for k in os.environ), "Hapus override COMPOSE_*.")
    revision=output(["git","rev-parse","HEAD"])
    require(os.environ.get("VERIFY_PUBLIC","0") in ("0","1"),"VERIFY_PUBLIC harus 0 atau 1.")
    require(re.fullmatch("[a-f0-9]{40}",revision),"SHA tidak valid.")
    require(not (ROOT/".state").is_symlink() and not STATE.is_symlink(),"State symlink ditolak.")
    os.umask(0o077)
    STATE.mkdir(parents=True,exist_ok=True)
    require(STATE.stat().st_mode & 0o077 == 0,"Direktori state harus privat.")
    with (STATE/"operator.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        legacy=STATE/"stack.env"
        current=ROOT/".env"
        require(not ((legacy.exists() or legacy.is_symlink()) and (current.exists() or current.is_symlink())),
                "Dua file konfigurasi Booking ditemukan. Pilih file asli; jangan timpa secret.")
        cfg=legacy if legacy.exists() or legacy.is_symlink() else current
        if action in ("config","deploy") and not cfg.exists() and not cfg.is_symlink():
            # Refuse to invent new secrets for any existing Booking stack.
            for command in (["docker","ps","-aq"],["docker","volume","ls","-q"]):
                require(not output(command+["--filter","label=com.docker.compose.project=booking"]), "Stack existing: pulihkan konfigurasi asli.")
            fd=os.open(cfg,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,"w") as f:
                for k in KEYS: f.write(k+"="+secrets.token_hex(32)+"\n")
                f.write("APP_ORIGIN=https://booking.mumix.biz.id\nAPP_PORT=3150\nWHATSAPP_NUMBER=\n")
                names={legacy:canonical for canonical,legacy in RESOURCE_ALIASES.items()}
                for k in BUDGETS: f.write(names.get(k,k)+"=\n")
            raise SystemExit("Isi anggaran CPU/RAM di "+str(cfg)+" lalu ulangi config.")
        private(cfg)
        settings={}
        for line in cfg.read_text().splitlines():
            if not line or line.startswith("#"): continue
            k,sep,v=line.partition("=")
            require(sep and k not in settings and re.fullmatch(r"[A-Za-z0-9:/._-]*",v),"Format konfigurasi salah.")
            settings[k]=v
        for canonical,legacy in RESOURCE_ALIASES.items():
            if canonical in settings:
                require(legacy not in settings,"Gunakan satu nama resource: "+canonical)
                settings[legacy]=settings.pop(canonical)
        require(set(settings)-{"WHATSAPP_NUMBER","ADMIN_SSO_ENABLED","ADMIN_SSO_CLIENT_SECRET","ADMIN_SSO_STATE_KEY"}==set(KEYS+BUDGETS+("APP_ORIGIN","APP_PORT")),"Key konfigurasi tidak cocok.")
        require(settings.get('ADMIN_SSO_ENABLED','0') in ('0','1'),'ADMIN_SSO_ENABLED harus 0 atau 1')
        if settings.get('ADMIN_SSO_ENABLED')=='1':
            require(bool(re.fullmatch(r'[A-Za-z0-9_-]{32,256}',settings.get('ADMIN_SSO_CLIENT_SECRET',''))) and bool(re.fullmatch(r'[a-f0-9]{64}',settings.get('ADMIN_SSO_STATE_KEY',''))) and settings['ADMIN_SSO_STATE_KEY'] not in {settings[k] for k in KEYS},'Konfigurasi SSO tidak valid')
        require(not settings.get("WHATSAPP_NUMBER") or re.fullmatch(r"[0-9]{8,15}",settings["WHATSAPP_NUMBER"]),"WHATSAPP_NUMBER harus angka internasional tanpa +.")
        require(all(re.fullmatch("[a-f0-9]{64}",settings[k]) for k in KEYS) and len({settings[k] for k in KEYS})==len(KEYS),"Secret harus unik dan hex 32 byte.")
        require(settings["APP_ORIGIN"]=="https://booking.mumix.biz.id","Origin produksi tidak cocok.")
        require(settings["APP_PORT"].isdigit() and 1024<=int(settings["APP_PORT"])<=65535,"Port tidak valid.")
        for k in BUDGETS:
            require(bool(re.fullmatch(r"(?:[0-9]+(?:\.[0-9]+)?)",settings[k])) and float(settings[k])>0 if k.endswith("CPUS") else bool(re.fullmatch(r"[1-9][0-9]*[mMgG]",settings[k])),"Isi anggaran "+k)
        record=STATE/"release.json"
        prior=read_record(record)
        pending_path=STATE/"pending.json"
        pending=read_record(pending_path)
        if action in ("sso-stage","sso-check","sso-bind"):
            require(os.environ.get("IDENTITY_TEST_ONLY")=="disposable","SSO hanya untuk staging disposable.")
            require(prior and not pending and prior["revision"]==revision and prior["schema"]==schema(),"Rilis staging Booking harus cocok dengan checkout.")
            verify_release(prior)
            if action=="sso-stage":
                start(prior)
                return
            account=os.environ.get("IDENTITY_STAGE_ACCOUNT","")
            subject=sys.stdin.read().strip()
            require(re.fullmatch(r"identity-test-[a-z0-9._-]{1,100}",account) and re.fullmatch(r"[0-9a-fA-F-]{36}",subject),"Akun staging sintetis dan subject UUID diperlukan.")
            require(action!="sso-bind" or settings.get("ADMIN_SSO_ENABLED")=="1","Flag SSO staging belum aktif.")
            compose("--profile","provision","run","--rm","-T","--no-deps","--pull","never","migrate","scripts/bind-admin-sso.mjs",account,* (["--check"] if action=="sso-check" else []),input=subject+"\n",text=True,rev=revision)
            return
        if action=="resources":
            require(prior and not pending,"Resources memerlukan rilis Booking aktif tanpa rollout pending.")
            verify_release(prior)
            model=capture("config","--format","json",rev=prior["revision"])
            run([sys.executable,str(ROOT.parents[1]/"infra/deploy/resources.py"),"booking"],input=model,text=True)
            verify_release(prior)
            return
        if action in ("deploy","update","verify","restart","rollback","admin") and pending and prior and pending["revision"]==prior["revision"] and pending["schema"]==prior["schema"]:
            verify_release(prior)
            pending_path.unlink()
            pending=None
        if action=="config":
            validate_compose()
        elif action=="build":
            require(not (prior and prior["revision"]==revision),"Revisi aktif tidak dibangun ulang; gunakan image aktif.")
            build()
        elif action in ("deploy","update"):
            rollout(action,prior,pending,record,pending_path)
        elif action=="rollback":
            require(not pending and prior and prior.get("previous"),"Tidak ada rilis sebelumnya atau rollout masih pending.")
            old=prior["previous"]
            require(old["schema"]==prior["schema"]==applied_schema(),"Rollback beda schema ditolak; gunakan prosedur restore yang telah diuji.")
            require(checked_image(old["revision"])==old["image"],"Image rollback berbeda.")
            start(old)
            write(record,{**old,"previous":{k:prior[k] for k in ("revision","schema","image")}})
        elif action=="verify":
            require(not pending and prior,"Tidak ada rilis aktif sehat atau rollout masih pending.")
            verify_release(prior)
            if os.environ.get("VERIFY_PUBLIC")=="1": verify(True)
        elif action=="restart":
            require(not pending and prior,"Tidak ada rilis aktif atau rollout masih pending.")
            require(applied_schema()==prior["schema"] and checked_image(prior["revision"])==prior["image"],"Restart ditolak: schema/image berbeda.")
            compose("restart","--no-deps","frontend",rev=prior["revision"])
            start(prior)
        elif action=="reset-password":
            require(not pending and prior and prior["revision"]==revision,"Update ke revisi checkout terlebih dahulu; rollout tidak boleh pending.")
            verify_release(prior)
            reset_admin_password(prior["revision"])
        elif action=="admin":
            require(not pending and prior and prior["revision"]==revision,"Gunakan checkout rilis aktif untuk bootstrap admin.")
            admin(prior["revision"])
        elif action=="status":
            compose("ps",rev=prior["revision"] if prior else revision)
        elif action=="images":
            for repo in ("mumix-booking-runtime","mumix-booking-operator"):
                run(["docker","image","ls",repo])
        elif action=="logs":
            compose("logs","--tail","100",rev=prior["revision"] if prior else revision)


if __name__=="__main__":
    try:
        main()
    except (subprocess.CalledProcessError,urllib.error.URLError,OSError,EOFError,ValueError,KeyError) as e:
        raise SystemExit("Operasi Booking gagal ("+type(e).__name__+"). Periksa status/log; jangan hapus volume.") from None
