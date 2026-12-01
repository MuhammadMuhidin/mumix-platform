"""One-time setup, schedule management and guided isolated recovery preparation."""
import datetime as dt
import getpass
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

from archive import PRODUCTS, private_dir, private_file, key_setup
from catalog import load, timestamp
from jobs import serial_lock
from monitoring import atomic_json, event, telegram, status
from operation import root_paths, restore_test
from scheduler import READ_ONLY_PRODUCTS

ROOT=Path(__file__).resolve().parents[2]
ORDER=("wedding","cash","order","booking")
TIMERS=("mumix-backup.timer","mumix-restore-test.timer")

def run(*args,**kwargs):
    return subprocess.run(args,check=True,timeout=60,**kwargs)

def installed_products():
    result=[]
    for p in ORDER:
        ids=run("docker","ps","-aq","--filter","label=com.docker.compose.project="+p,
                text=True,stdout=subprocess.PIPE).stdout.strip()
        if ids:
            result.append(p)
    return result

def setup():
    for cmd in ("docker","gpg","gpgconf","systemctl","loginctl","make","findmnt","lsblk"):
        if not shutil.which(cmd):
            raise ValueError("Missing required host dependency: "+cmd)
    root=private_dir(Path.home()/".mumix-backup")
    keys=private_dir(root/"keys")
    private_dir(root/"status")
    products=installed_products()
    if not products:
        raise ValueError("No installed database products detected")
    with serial_lock(root/"serial.lock"):
        for p in products:
            dest=private_dir(root/p)
            key=keys/p
            if not key.exists() and not key.is_symlink() and any(dest.iterdir()):
                raise ValueError("Existing backup without original key")
            key_setup(key)
        path=root/"platform.json"
        if path.exists() or path.is_symlink():
            private_file(path)
            old=json.loads(path.read_text())
            if old["checkout"]!=str(ROOT):
                raise ValueError("Existing scheduler points to another checkout")
            products=[p for p in ORDER if p in set(products)|set(old["products"])]
        atomic_json(path,{"checkout":str(ROOT),"products":products})
        cfg=root/"telegram.json"
        if not cfg.exists() and not cfg.is_symlink():
            from monitoring import TOKEN,CHAT
            token=getpass.getpass("Telegram Bot Token: ").strip()
            chat=getpass.getpass("Telegram Chat ID: ").strip()
            if not TOKEN.fullmatch(token) or not CHAT.fullmatch(chat):
                raise ValueError("Invalid Telegram configuration")
            atomic_json(cfg,{"token":token,"chat_id":chat})
        print("Simpan salinan kunci recovery di lokasi aman terpisah:")
        print(keys)
        from staging import encrypted_mount
        stage_cfg=root/"staging.json"
        if stage_cfg.exists() or stage_cfg.is_symlink():
            private_file(stage_cfg)
            stage=json.loads(stage_cfg.read_text())
            encrypted_mount(Path(stage["path"]))
        else:
            path=Path(input("Direktori staging privat pada filesystem dm-crypt yang sudah terpasang: ").strip())
            encrypted_mount(path)
            private_dir(path)
            if input("Salinan kunci recovery seluruh produk sudah disimpan terpisah? Ketik YA: ").strip()!="YA":
                raise ValueError("Key escrow not confirmed")
            atomic_json(stage_cfg,{"path":str(path),"key_escrow_confirmed":True})
        print("Encrypted staging verified. Docker data root is checked again before every restore.")
        from operation import docker_runner
        from staging import verify_docker_storage
        from restore_daemon import daemon_runner, validate_dedicated, select_restore_docker
        restore_cfg=root/"restore-daemon.json"
        if restore_cfg.exists() or restore_cfg.is_symlink():
            select_restore_docker(docker_runner)
        else:
            try:
                verify_docker_storage(docker_runner)
            except (ValueError,OSError,subprocess.SubprocessError):
                print("Docker root tidak terenkripsi. Jangan migrasi disk produksi untuk memenuhi pemeriksaan ini.")
                socket=input("Socket daemon restore lokal terpisah yang sudah siap (kosong untuk tunda): ").strip()
                if socket:
                    validate_dedicated(docker_runner,daemon_runner(socket))
                    atomic_json(restore_cfg,{"socket":socket})
                else:
                    print("Restore/rehearsal tetap diblokir sampai daemon terenkripsi tersedia.")
    telegram(cfg,event("platform","weekly","ok"))
    if set(products)-READ_ONLY_PRODUCTS:
        print("Scheduler belum dapat diaktifkan: read-only maintenance belum lulus acceptance.")
        print("Konfigurasi dan key sudah tersimpan tanpa rotasi. Tidak ada timer yang diaktifkan.")
        return
    if input("Pasang dan aktifkan timer user systemd? Ketik YA: ").strip()=="YA":
        install_timers(root,products)

def unit_quote(path):
    value=str(path)
    if "\n" in value or "\r" in value:
        raise ValueError("Unsafe systemd path")
    return '"' + value.replace("%","%%").replace("\\","\\\\").replace('"','\\"') + '"'

def install_timers(root,products):
    if set(products)-READ_ONLY_PRODUCTS:
        raise ValueError("Read-only backup acceptance incomplete")
    if run("loginctl","show-user",str(os.getuid()),"-p","Linger","--value",
           text=True,stdout=subprocess.PIPE).stdout.strip()!="yes":
        raise ValueError("Enable user lingering with operator approval before scheduling")
    units=Path.home()/".config/systemd/user"
    units.mkdir(mode=0o700,parents=True,exist_ok=True)
    if units.is_symlink():
        raise ValueError("Systemd user directory is a symlink")
    for timer,action in zip(TIMERS,("daily","weekly")):
        service=timer.replace(".timer",".service")
        script=ROOT/"infra/backup/scheduler.py"
        from restore import budget
        cpu, memory=budget()
        body=("[Unit]\nDescription=MUMIX "+action+" backup job\n"
              "[Service]\nType=oneshot\nUMask=0077\nNice=15\nIOSchedulingClass=idle\n"
              "CPUQuota="+str(float(cpu)*100)+"%\nMemoryMax="+memory+"\n"
              "WorkingDirectory="+unit_quote(ROOT)+"\n"
              "Environment=MUMIX_BACKUP_EXPERIMENTAL=1\n"
              "ExecStart="+unit_quote(sys.executable)+" "+unit_quote(script)+" "+action+"\n"
              "TimeoutStartSec=12h\n")
        for name,content in ((service,body),(timer,(ROOT/"infra/backup/systemd"/timer).read_text())):
            dst=units/name
            if dst.exists() or dst.is_symlink():
                if dst.is_symlink() or dst.read_text()!=content:
                    raise ValueError("Existing systemd unit differs; review before replacement")
            else:
                fd=os.open(dst,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
                with os.fdopen(fd,"w") as stream:
                    stream.write(content)
    run("systemctl","--user","daemon-reload")
    run("systemctl","--user","enable","--now",*TIMERS)

def schedule(action):
    root=private_dir(Path.home()/".mumix-backup")
    if action=="status":
        subprocess.run(["systemctl","--user","list-timers","--all",*TIMERS],check=False)
        return
    if action=="disable":
        run("systemctl","--user","disable","--now",*TIMERS)
        return
    path=root/"platform.json"
    private_file(path)
    config=json.loads(path.read_text())
    if config["checkout"]!=str(ROOT):
        raise ValueError("Scheduler checkout mismatch")
    install_timers(root,config["products"])

def backup_status():
    root=Path.home()/".mumix-backup"
    if not root.is_dir():
        print("Backup setup not initialized.")
        return
    private_dir(root)
    keys=private_dir(root/"keys")
    print("Local disk free bytes:",shutil.disk_usage(root).free)
    for p in ORDER:
        if not (keys/p).is_file():
            continue
        _,key,dest,_=root_paths(p)
        entries=load(p,key,dest)["entries"]
        usable=[r for r in entries if r["verified"]]
        latest=max(usable,key=lambda r:timestamp(r["created"])) if usable else None
        print(json.dumps({"product":p,"archive_count":len(entries),
                          "total_bytes":sum(r["size"] for r in entries),
                          "latest":latest,"read_only_accepted":p in READ_ONLY_PRODUCTS},sort_keys=True))
    print(json.dumps({"events":status(private_dir(root/"status"))},sort_keys=True))

def recovery(product):
    if product not in PRODUCTS or not sys.stdin.isatty():
        raise ValueError("Guided recovery requires product and interactive terminal")
    _,key,dest,state=root_paths(product)
    with serial_lock(Path.home()/".mumix-backup/serial.lock"):
        entries=[r for r in load(product,key,dest)["entries"] if r["verified"]]
    entries=sorted(entries,key=lambda r:timestamp(r["created"]),reverse=True)
    if not entries:
        raise ValueError("No verified archive")
    for i,row in enumerate(entries,1):
        print(i,row["created"],row["kind"],row["restore"],row["size"])
    selected=int(input("Pilih nomor backup: "))
    if selected<1 or selected>len(entries):
        raise ValueError("Invalid backup selection")
    row=entries[selected-1]
    print("Snapshot:",row["created"])
    print("Transaksi setelah snapshot perlu direkonsiliasi. Produksi tidak akan diubah.")
    if input("Jalankan verifikasi restore terisolasi? Ketik YA: ").strip()!="YA":
        return
    result=restore_test(product,row["archive"])
    atomic_json(state/(product+"-recovery-plan.json"),
                {"product":product,"archive":row["archive"],"snapshot":row["created"],
                 "verified_at":dt.datetime.now(dt.timezone.utc).isoformat(),"cutover":"not-authorized"})
    print("Restore test verified. Tidak ada cutover: promotion adapter belum lulus acceptance.")
    print("Volume dan rilis produksi tetap tidak disentuh.")

def main():
    action=sys.argv[1] if len(sys.argv)==2 else ""
    if action=="setup":
        setup()
    elif action=="status":
        backup_status()
    elif action in ("schedule","schedule-status","schedule-disable"):
        schedule({"schedule":"enable","schedule-status":"status","schedule-disable":"disable"}[action])
    elif action=="recovery":
        recovery(os.environ.get("PRODUCT",""))
    else:
        raise ValueError("Unknown backup operation")

if __name__=="__main__":
    try:
        main()
    except (Exception,SystemExit):
        print("Backup operator action failed. Review private configuration and acceptance checklist.",file=sys.stderr)
        sys.exit(1)
