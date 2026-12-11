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

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".state" / "booking"
KEYS = ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "RUNTIME_PASSWORD", "MINIO_ROOT_PASSWORD", "STORAGE_PASSWORD", "BOOKING_TOKEN_SECRET")
BUDGETS = tuple(f"{name}_{kind}" for name in ("APP","DB","STORAGE") for kind in ("CPUS","MEMORY"))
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
def verify_public():
    url = "https://booking.mumix.biz.id/api/health"
    # Match the public HTTPS transport used by the other Mumix products.
    # Disable curlrc, require HTTPS and normal certificate verification,
    # reject redirects/non-200 and retain the JSON readiness contract.
    result = subprocess.run(
        ["curl", "--disable", "--proto", "=https", "--silent", "--show-error",
         "--max-time", "15", "--max-filesize", "1048576",
         "--header", "Cache-Control: no-cache", "--write-out", "\n%{http_code}", url],
        capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode:
        reason = {5: "resolusi proxy gagal", 6: "resolusi DNS gagal",
                  7: "koneksi gagal", 28: "koneksi/respons timeout",
                  35: "koneksi TLS gagal", 60: "verifikasi sertifikat TLS gagal"}.get(
                      result.returncode, f"curl exit {result.returncode}")
        require(False, f"Readiness Booking publik gagal: {reason}.")
    body, separator, status = result.stdout.rpartition("\n")
    require(separator and status == "200",
            f"Readiness Booking publik gagal: HTTP {status if re.fullmatch(r'[0-9]{3}', status) else 'tidak valid'}.")
    try:
        payload = json.loads(body)
    except ValueError:
        payload = None
    require(isinstance(payload, dict) and payload.get("ok") is True,
            "Readiness Booking publik gagal: respons health tidak valid.")
    print("Booking readiness publik OK")

def verify(public=False):
    if public:
        return verify_public()
    # Probe from the existing container; no host port is needed, including during upgrade.
    probe = (
        "fetch('http://127.0.0.1:3000/api/health', "
        "{redirect:'manual',signal:AbortSignal.timeout(25000)})"
        ".then(async r=>{if(r.status!==200){console.error('Booking readiness HTTP '+r.status);"
        "process.exitCode=1;return;}const p=await r.json();"
        "if(p?.ok!==true){console.error('Booking readiness: respons health tidak valid');"
        "process.exitCode=1;}})"
        ".catch(()=>{console.error('Booking readiness: koneksi atau respons health gagal');"
        "process.exitCode=1;})"
    )
    try:
        compose("exec", "-T", "frontend", "/usr/local/bin/node", "-e", probe)
    except subprocess.CalledProcessError:
        raise SystemExit("Readiness Booking internal gagal; periksa status/log frontend.") from None
    print("Booking readiness OK")
def image(revision):
    return output(["docker","image","inspect","--format","{{.Id}} {{index .Config.Labels \"org.opencontainers.image.revision\"}}",f"booking-frontend:{revision}"])
def compose(*args, rev=None, **kw):
    e = {k:v for k,v in os.environ.items() if not k.startswith("COMPOSE_") and k not in RESOURCE_ALIASES}
    e.update(settings, BOOKING_REVISION=rev or revision, BOOKING_DB_NAME="booking", WHATSAPP_NUMBER=settings.get("WHATSAPP_NUMBER",""))
    e.pop("MUMIX_SMTP_DIRECTORY", None)
    if args[:1] == ("up",) and "frontend" in args and e.get("MUMIX_SMTP_PRODUCTION_DIRECTORY") == str(ROOT.parents[1]):
        e["MUMIX_SMTP_DIRECTORY"] = e["MUMIX_SMTP_PRODUCTION_DIRECTORY"]
    return run(["docker","compose","--env-file","/dev/null","-p","booking","-f","docker-compose.yml","-f","docker-compose.prod.yml",*args], env=e, **kw)
def validate_mounts(model):
    mounts=model["services"]["frontend"].get("tmpfs",[])
    require(isinstance(mounts,list) and all(isinstance(m,str) and m.startswith("/") for m in mounts),
            "Konfigurasi tmpfs frontend tidak valid: target mount harus absolut.")

def validate_compose():
    # Capture the expanded model without printing credentials.
    model = capture("--profile","provision","config","--format","json")
    validate_mounts(json.loads(model))
    run([sys.executable, str(ROOT.parents[1] / "infra/deploy/no-published-ports.py")], input=model, text=True)

def build():
    clean()
    validate_compose()
    compose("--profile","provision","build","postgres","minio","frontend","migrate")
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

def verify_existing_engines():
    model=json.loads(capture("config","--format","json"))["services"]
    for service in ("postgres","minio"):
        container=capture("ps","--all","-q",service)
        require(bool(re.fullmatch(r"[a-f0-9]{12,64}",container)),
                "Container database/storage existing tidak ditemukan; lakukan recovery terverifikasi.")
        actual=output(["docker","inspect","--format","{{.Config.Image}}",container])
        require(actual==model[service]["image"],
                "Perubahan engine Booking memerlukan backup dan cutover terverifikasi; jangan ganti image di volume produksi lama.")

def migration_backup(prior, expected, backup_id=None):
    context = hashlib.sha256(json.dumps([prior["schema"], expected], sort_keys=True).encode()).hexdigest()
    command = [sys.executable, str(ROOT.parents[1] / "infra/deploy/migration-backup.py"),
               "verify" if backup_id else "create", "booking", context]
    if backup_id:
        command.append(backup_id)
    return subprocess.check_output([*command, "booking"], text=True).strip()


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
    volume_names = set(output(["docker", "volume", "ls", "--format", "{{.Name}}"]).splitlines())
    require(not volume_names & {"booking_database", "booking_objects"},
            "Volume Booking lama ditemukan; gunakan instalasi bersih atau restore terverifikasi.")
    if prior:
        require({"booking_postgres_data", "booking_minio_data"} <= volume_names,
                "Volume rilis Booking tidak lengkap; hentikan rollout.")
        verify_existing_engines()
    build()
    runtime=checked_image(revision)
    run(["docker","network","inspect","proxy"],stdout=subprocess.DEVNULL)
    pending_record = {"revision":revision,"action":action,"schema":expected}
    if pending and pending.get("migration_backup"):
        pending_record["migration_backup"] = pending["migration_backup"]
    write(pending_path,pending_record)
    compose("up","-d","--no-build","--wait","postgres","minio")
    applied=applied_schema()
    check_prefix(applied,expected)
    if prior:
        require(all(applied.get(k)==v for k,v in prior["schema"].items()),"Histori rilis aktif hilang atau berubah; investigasi database.")
        if not pending:
            require(applied==prior["schema"],"Database berubah sejak rilis aktif.")
    # Stop the old frontend before provisioning or migrating, including retry.
    compose("stop","frontend")
    if prior and prior["schema"] != expected:
        backup_id = pending_record.get("migration_backup")
        if not backup_id:
            require(applied_schema() == prior["schema"],
                    "Migrasi sudah berubah tanpa backup tercatat; lakukan pemulihan terverifikasi.")
        pending_record["migration_backup"] = migration_backup(prior, expected, backup_id)
        write(pending_path, pending_record)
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
    require(action in {"config","build","deploy","update","resources","verify","status","restart","rollback","admin","reset-password","logs","images","backup"},"Target tidak dikenal.")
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
        require(set(settings)-{"WHATSAPP_NUMBER","TRUST_PROXY_IP"}==set(KEYS+BUDGETS+("APP_ORIGIN","APP_PORT")),"Key konfigurasi tidak cocok.")
        require(not settings.get("WHATSAPP_NUMBER") or re.fullmatch(r"[0-9]{8,15}",settings["WHATSAPP_NUMBER"]),"WHATSAPP_NUMBER harus angka internasional tanpa +.")
        require(settings.get("TRUST_PROXY_IP","no") in {"yes","no"},"TRUST_PROXY_IP harus yes atau no.")
        require(all(re.fullmatch("[a-f0-9]{64}",settings[k]) for k in KEYS) and len({settings[k] for k in KEYS})==len(KEYS),"Secret harus unik dan hex 32 byte.")
        require(settings["APP_ORIGIN"]=="https://booking.mumix.biz.id","Origin produksi tidak cocok.")
        require(settings["APP_PORT"].isdigit() and 1024<=int(settings["APP_PORT"])<=65535,"Port tidak valid.")
        for k in BUDGETS:
            require(bool(re.fullmatch(r"(?:[0-9]+(?:\.[0-9]+)?)",settings[k])) and float(settings[k])>0 if k.endswith("CPUS") else bool(re.fullmatch(r"[1-9][0-9]*[mMgG]",settings[k])),"Isi anggaran "+k)
        record=STATE/"release.json"
        prior=read_record(record)
        pending_path=STATE/"pending.json"
        pending=read_record(pending_path)
        if action=="backup":
            require(prior and not pending,"Backup memerlukan rilis aktif tanpa rollout pending.")
            verify_release(prior)
            import importlib.util
            spec=importlib.util.spec_from_file_location("business_backup",ROOT.parents[1]/"infra/deploy/business-backup.py")
            module=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            name=module.backup("booking",prior,STATE)
            verify_release(prior)
            module.mark_verified(STATE,name)
            print("Backup lokal Booking:",name)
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
            validate_compose()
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
            validate_compose()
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
            for repo in ("booking-frontend","booking-operator"):
                run(["docker","image","ls",repo])
        elif action=="logs":
            compose("logs","--tail","100",rev=prior["revision"] if prior else revision)


if __name__=="__main__":
    try:
        main()
    except (subprocess.SubprocessError,OSError,EOFError,ValueError,KeyError) as e:
        raise SystemExit("Operasi Booking gagal ("+type(e).__name__+"). Periksa status/log; jangan hapus volume.") from None
