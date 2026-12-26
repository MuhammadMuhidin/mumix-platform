"""Operate only the produk Compose project. Never delete volumes or rotate secrets."""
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

PRODUCT = sys.argv.pop(1)
if PRODUCT not in ("kos", "laundry", "absen"):
    raise SystemExit("Produk tidak valid.")
ROOT = Path(__file__).resolve().parents[2] / "apps" / PRODUCT
sys.path.insert(0, str(ROOT.parents[1] / "infra/deploy"))
import public_health
import operator_state
import migration_rollout
import importlib.util
import admin_credentials as shared_admin
import operator_config as shared_config
STATE = ROOT / ".state" / PRODUCT
KEYS = ("POSTGRES_PASSWORD", "MIGRATOR_PASSWORD", "CONTROL_PASSWORD", "TENANT_PASSWORD", "ATTENDANCE_QR_SECRET" if PRODUCT == "absen" else "PRIVATE_TOKEN_SECRET")
BUDGETS = tuple(f"{name}_{kind}" for name in ("FRONTEND","POSTGRES") for kind in ("CPUS","MEMORY"))
RESOURCE_ALIASES = {key:key for key in BUDGETS}
# Routine deploy/update use correct-only checks; explicit verify/rollback keep the full negative probe.
FULL_ROLE_TEST = True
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
    operator_state.write_text(path, json.dumps(obj))
def clean():
    require(not output(["git","status","--porcelain","--untracked-files=normal","--",".","../../infra/deploy","../../Makefile"]), "Checkout produk harus bersih.")
def schema():
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((ROOT / "db/migrations").glob("*.sql"))}
def verify_public():
    public_health.verify(PRODUCT)

def verify(public=False):
    if public:
        return verify_public()
    # Probe from the existing container; no host port is needed, including during upgrade.
    probe = public_health.internal_probe(PRODUCT)
    try:
        compose("exec", "-T", "frontend", "/usr/local/bin/node", "-e", probe)
    except subprocess.CalledProcessError:
        raise SystemExit("Readiness produk internal gagal; periksa status/log frontend.") from None
    print("produk readiness OK")
def image(revision):
    return output(["docker","image","inspect","--format","{{.Id}} {{index .Config.Labels \"org.opencontainers.image.revision\"}}",f"{PRODUCT}-frontend:{revision}"])
def compose(*args, rev=None, **kw):
    e = {k:v for k,v in os.environ.items() if not k.startswith("COMPOSE_") and k not in RESOURCE_ALIASES and k not in {"ADMIN_PASSWORD", "ADMIN_EMAIL", "ADMIN_USERNAME", "MUMIX_BOOTSTRAP_PLAN"}}
    e.update(settings, PRODUCT_REVISION=rev or revision, PRODUCT_DB_NAME=PRODUCT, WHATSAPP_NUMBER=settings.get("WHATSAPP_NUMBER",""))
    e.pop("MUMIX_SMTP_DIRECTORY", None)
    if args[:1] == ("up",) and "frontend" in args and e.get("MUMIX_SMTP_PRODUCTION_DIRECTORY") == str(ROOT.parents[1]):
        e["MUMIX_SMTP_DIRECTORY"] = e["MUMIX_SMTP_PRODUCTION_DIRECTORY"]
    return run(["docker","compose","--env-file","/dev/null","-p",PRODUCT,"-f","docker-compose.yml","-f","docker-compose.prod.yml",*args], env=e, **kw)
def validate_mounts(model):
    mounts=model["services"]["frontend"].get("tmpfs",[])
    require(isinstance(mounts,list) and all(isinstance(m,str) and m.startswith("/") for m in mounts),
            "Konfigurasi tmpfs frontend tidak valid: target mount harus absolut.")

def validate_compose():
    # Capture the expanded model without printing credentials.
    model = capture("--profile","provision","config","--format","json")
    validate_mounts(json.loads(model))
    run([sys.executable, str(ROOT.parents[1] / "infra/deploy/no-published-ports.py")], input=model, text=True)

def build(*, include_engines=True):
    clean()
    validate_compose()
    engines = ["postgres"] if include_engines else []
    compose("--profile", "provision", "build", *engines, "frontend", "migrate")
def capture(*args, rev=None):
    return compose(*args, rev=rev, capture_output=True, text=True).stdout.strip()

def sql(query, rev=None):
    # Local socket, read-only metadata query; no password in argv or output.
    return capture("exec","-T","postgres","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",PRODUCT,"-c",query,rev=rev)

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
    require(len(parts)==2 and parts[1]==rev and re.fullmatch(r"sha256:[a-f0-9]{64}",parts[0]),"Identitas image produk tidak valid.")
    return info

def verify_roles(full=None):
    if full is None:
        full = FULL_ROLE_TEST
    probe=(ROOT.parents[1]/"infra/docker/verify-postgres-roles.sh").read_text()
    if not full:
        probe = "export SKIP_NEGATIVE_TEST=1\n" + probe
    compose("exec","-T","postgres","sh","-s","--",PRODUCT+"-postgres",PRODUCT,PRODUCT+"_migrator","MIGRATOR_PASSWORD",PRODUCT+"_control","CONTROL_PASSWORD",PRODUCT+"_tenant","TENANT_PASSWORD",input=probe,text=True)

def verify_release(record):
    require(applied_schema(record["revision"])==record["schema"],"Schema database berbeda dari rilis.")
    require(checked_image(record["revision"])==record["image"],"Image rilis berbeda.")
    container=capture("ps","--status","running","-q","frontend",rev=record["revision"])
    require(bool(re.fullmatch(r"[a-f0-9]{12,64}",container)),"Frontend rilis tidak berjalan.")
    require(output(["docker","inspect","--format","{{.Image}}",container])==record["image"].split()[0],"Container menjalankan image berbeda.")
    verify_roles()
    verify()

def start(record):
    try:
        compose("up","-d","--no-deps","--no-build","--wait","--wait-timeout","240","frontend",rev=record["revision"])
        verify_release(record)
    except (Exception,SystemExit):
        compose("stop","frontend",rev=record["revision"])
        raise

def admin(rev=None):
    count=sql("SELECT count(*) FROM public.accounts WHERE role='ADMIN'",rev)
    require(count in ("0","1"),"Jumlah admin tidak valid; investigasi akun existing.")
    if count=="1":
        os.environ.pop("ADMIN_PASSWORD", None)
        print("Admin produk sudah tersedia; tidak direset.")
        return
    username, password = shared_admin.read_bootstrap(
        validate=lambda identity, secret: len(identity) <= 120)
    compose("--profile","provision","run","--rm","-T","--no-deps","migrate","scripts/admin.mjs",username,input=password+"\n",text=True,rev=rev)

def reset_admin_password(rev):
    identity, password = shared_admin.read_reset(
        validate=lambda identity, secret: len(identity) <= 120)
    compose("--profile","provision","run","--rm","-T","--no-deps","--pull","never","migrate",
            "scripts/admin.mjs",identity,"reset-password",input=password+"\n",text=True,rev=rev)


def read_record(path):
    return operator_state.read_json(path)

def pending_compatible(pending,rev,action,expected):
    require(pending["action"]==action and pending["schema"]==expected,"Rollout pending berbeda aksi/schema. Pulihkan revisi pending; jangan hapus state.")
    require(bool(re.fullmatch(r"[a-f0-9]{40}",pending["revision"])),"SHA pending tidak valid.")
    if pending["revision"]!=rev:
        run(["git","merge-base","--is-ancestor",pending["revision"],rev])

def verify_existing_engines():
    model=json.loads(capture("config","--format","json"))["services"]
    for service in ("postgres",):
        container=capture("ps","--all","-q",service)
        require(bool(re.fullmatch(r"[a-f0-9]{12,64}",container)),
                "Container database/storage existing tidak ditemukan; lakukan recovery terverifikasi.")
        actual=output(["docker","inspect","--format","{{.Config.Image}}",container])
        running_id = output(["docker", "inspect", "--format", "{{.Image}}", container])
        tagged_id = output(["docker", "image", "inspect", "--format", "{{.Id}}", actual])
        require(actual == model[service]["image"] and running_id == tagged_id,
                "Perubahan engine produk memerlukan backup dan cutover terverifikasi; jangan ganti image di volume produksi lama.")

def pending_update_frontend(prior, pending):
    migration_rollout.pending_update(pending)
    rev = prior["revision"]
    return migration_rollout.release_frontend(
        prior, lambda: applied_schema(rev),
        lambda: capture("ps", "--all", "--quiet", "frontend", rev=rev), output=output)


def resume_active_frontend(prior, pending, pending_path):
    migration_rollout.resume_pending_frontend(
        pending_path, pending, lambda: pending_update_frontend(prior, pending),
        lambda: verify_release(prior))


def rollout(action, prior, pending, record_path, pending_path):
    clean()
    expected=schema()
    decision = operator_state.rollout_decision(action, prior, pending, revision)
    if pending:
        pending_compatible(pending,revision,action,expected)
    if prior and not pending:
        verify_release(prior)
        if decision == "verify":
            print("Revisi produk sudah aktif dan sehat.")
            return
    volume_names = set(output(["docker", "volume", "ls", "--format", "{{.Name}}"]).splitlines())
    require(prior or pending or PRODUCT+"_postgres_data" not in volume_names, "Volume tanpa state rilis; lakukan recovery terverifikasi.")
    if prior:
        require({PRODUCT+"_postgres_data"} <= volume_names,
                "Volume rilis produk tidak lengkap; hentikan rollout.")
        verify_existing_engines()
    build(include_engines=prior is None)
    runtime=checked_image(revision)
    run(["docker","network","inspect","proxy"],stdout=subprocess.DEVNULL)
    pending_record = {"revision":revision,"action":action,"schema":expected}
    if pending and pending.get("migration_backup"):
        pending_record["migration_backup"] = pending["migration_backup"]
    write(pending_path,pending_record)
    compose("up","-d","--no-build","--wait","postgres")
    verify_roles()
    applied=applied_schema()
    check_prefix(applied,expected)
    if prior:
        require(all(applied.get(k)==v for k,v in prior["schema"].items()),"Histori rilis aktif hilang atau berubah; investigasi database.")
        if not pending:
            require(applied==prior["schema"],"Database berubah sejak rilis aktif.")
    if prior:
        migration_rollout.before_migration(
            PRODUCT, prior["schema"], expected, applied_schema, pending_path, pending_record,
            lambda: compose("stop", "frontend"),
            lambda latest: resume_active_frontend(prior, latest, pending_path))
    else:
        compose("stop", "frontend")
    compose("--profile","provision","run","--rm","-T","--no-deps","migrate")
    require(applied_schema()==expected,"Histori migrasi tidak sama dengan checkout.")
    admin(revision)
    current={"revision":revision,"schema":expected,"image":runtime}
    start(current)
    write(record_path,{**current,"previous":{k:prior[k] for k in ("revision","schema","image")} if prior else None})
    pending_path.unlink()
    print("produk release ready:",revision)

def main():
    global revision,settings,FULL_ROLE_TEST
    os.chdir(ROOT)
    require(len(sys.argv)==2,"Satu target diperlukan.")
    action=sys.argv[1]
    require(action in {"config","build","deploy","update","resources","verify","status","restart","rollback","admin","reset-password","logs","images","backup"},"Target tidak dikenal.")
    FULL_ROLE_TEST = action not in ("deploy","update")
    require(not any(k.startswith("COMPOSE_") for k in os.environ), "Hapus override COMPOSE_*.")
    revision=output(["git","rev-parse","HEAD"])
    require(os.environ.get("VERIFY_PUBLIC","0") in ("0","1"),"VERIFY_PUBLIC harus 0 atau 1.")
    require(re.fullmatch("[a-f0-9]{40}",revision),"SHA tidak valid.")
    os.umask(0o077)
    try:
        operator_state.directory(STATE.parent, private=False, create=True)
        operator_state.directory(STATE, create=True)
        operator_state.directory(STATE / "migration-backups")
    except (OSError, ValueError) as error:
        raise SystemExit(f"Preflight state produk gagal: {error}. Jangan hapus state atau volume.") from None
    with operator_state.exclusive_lock(STATE / "operator.lock"):
        legacy=STATE/"stack.env"
        current=ROOT/".env"
        require(not ((legacy.exists() or legacy.is_symlink()) and (current.exists() or current.is_symlink())),
                "Dua file konfigurasi produk ditemukan. Pilih file asli; jangan timpa secret.")
        cfg=legacy if legacy.exists() or legacy.is_symlink() else current
        if action in ("config","deploy") and not cfg.exists() and not cfg.is_symlink():
            # Refuse to invent new secrets for any existing produk stack.
            require(not any((STATE / name).exists() or (STATE / name).is_symlink() for name in ("release.json", "pending.json")), "State produk existing: pulihkan konfigurasi asli.")
            for command in (["docker","ps","-aq"],["docker","volume","ls","-q"]):
                require(not output(command+["--filter",f"label=com.docker.compose.project={PRODUCT}"]), "Stack existing: pulihkan konfigurasi asli.")
            initial = {k: secrets.token_hex(32) for k in KEYS}
            initial.update(APP_ORIGIN=f"https://{PRODUCT}.mumix.biz.id", APP_PORT={"kos":"3160","laundry":"3170","absen":"3180"}[PRODUCT], WHATSAPP_NUMBER="")
            initial.update(dict.fromkeys(BUDGETS, ""))
            shared_config.fill_bootstrap(PRODUCT, initial, RESOURCE_ALIASES)
            names = {legacy: canonical for canonical, legacy in RESOURCE_ALIASES.items()}
            fd=os.open(cfg,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,"w") as f:
                for k, value in initial.items():
                    f.write(names.get(k,k)+"="+value+"\n")
            if not os.environ.get("MUMIX_BOOTSTRAP_PLAN"):
                raise SystemExit("Isi anggaran CPU/RAM di "+str(cfg)+" lalu ulangi config.")
        settings = shared_config.read(cfg)
        require(set(settings)-{"WHATSAPP_NUMBER","TRUST_PROXY_IP"}==set(KEYS+BUDGETS+("APP_ORIGIN","APP_PORT")),"Key konfigurasi tidak cocok.")
        require(not settings.get("WHATSAPP_NUMBER") or re.fullmatch(r"[0-9]{8,15}",settings["WHATSAPP_NUMBER"]),"WHATSAPP_NUMBER harus angka internasional tanpa +.")
        require(settings.get("TRUST_PROXY_IP","no") in {"yes","no"},"TRUST_PROXY_IP harus yes atau no.")
        require(all(re.fullmatch("[a-f0-9]{64}",settings[k]) for k in KEYS) and len({settings[k] for k in KEYS})==len(KEYS),"Secret harus unik dan hex 32 byte.")
        require(settings["APP_ORIGIN"]==f"https://{PRODUCT}.mumix.biz.id","Origin produksi tidak cocok.")
        require(settings["APP_PORT"].isdigit() and 1024<=int(settings["APP_PORT"])<=65535,"Port tidak valid.")
        for k in BUDGETS:
            require(shared_config.valid_cpu(settings[k]) if k.endswith("CPUS") else shared_config.valid_memory(settings[k]),"Isi anggaran "+k)
        record=STATE/"release.json"
        prior=read_record(record)
        pending_path=STATE/"pending.json"
        pending=read_record(pending_path)
        if action=="backup":
            require(prior and not pending,"Backup memerlukan rilis aktif tanpa rollout pending.")
            verify_release(prior)
            spec=importlib.util.spec_from_file_location("business_backup",Path(__file__).with_name("business-backup.py"))
            backup=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(backup)
            name=backup.backup(PRODUCT,prior,STATE)
            verify_release(prior)
            backup.mark_verified(STATE,name)
            print("Backup terverifikasi:",name)
            return
        if action=="resources":
            require(prior and not pending,"Resources memerlukan rilis produk aktif tanpa rollout pending.")
            verify_release(prior)
            model=capture("config","--format","json",rev=prior["revision"])
            run([sys.executable,str(ROOT.parents[1]/"infra/deploy/resources.py"),PRODUCT],input=model,text=True)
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
            require(prior,"Tidak ada rilis aktif sehat.")
            verify_release(prior)
            if os.environ.get("VERIFY_PUBLIC")=="1": verify(True)
        elif action=="restart":
            validate_compose()
            require(prior,"Tidak ada rilis aktif.")
            if pending:
                resume_active_frontend(prior, pending, pending_path)
                return
            require(applied_schema()==prior["schema"] and checked_image(prior["revision"])==prior["image"],"Restart ditolak: schema/image berbeda.")
            compose("restart","--no-deps","frontend",rev=prior["revision"])
            start(prior)
        elif action=="reset-password":
            require(not pending and prior and prior["revision"]==revision,"Update ke revisi checkout terlebih dahulu; rollout tidak boleh pending.")
            verify_release(prior)
            reset_admin_password(prior["revision"])
        elif action=="admin":
            operator_state.require_admin_release(prior, pending, revision)
            verify_release(prior)
            admin(prior["revision"])
        elif action=="status":
            compose("ps",rev=prior["revision"] if prior else revision)
        elif action=="images":
            for repo in (PRODUCT+"-frontend",PRODUCT+"-operator"):
                run(["docker","image","ls",repo])
        elif action=="logs":
            compose("logs","--tail","100",rev=prior["revision"] if prior else revision)


if __name__=="__main__":
    try:
        main()
    except (subprocess.SubprocessError,OSError,EOFError,ValueError,KeyError) as e:
        raise SystemExit("Operasi produk gagal ("+type(e).__name__+"). Periksa status/log; jangan hapus volume.") from None
