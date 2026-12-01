"""Real PostgreSQL/MinIO round-trip smoke for a dedicated empty fixture daemon.

Synthetic Order schema and storage only. Never connect to a production daemon.
Does not certify native product migrations, read-only operation or cutover.
Images must already be present; this runner never pulls, prunes or uses production
configuration. Requires explicit confirmation and rejects any existing container
or volume on the selected Docker daemon.
"""
import argparse
import json
import os
import re
import secrets
import subprocess
import tempfile
from pathlib import Path
from unittest.mock import patch

from adapters import layout, load_object_helper, write_payload
from archive import private_dir,key_setup,publish
from invariants import fingerprint
from restore import isolated,wait_ready,restore_standard,IMAGE
from storage_proof import object_inventory
from volume_snapshot import export_volume

ROOT=Path(__file__).resolve().parents[2]

def docker(*args, **kwargs):
    return subprocess.run(["docker",*args],check=True,timeout=300,**kwargs)

def output(*args):
    return docker(*args,text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL).stdout.strip()

def image_id(ref):
    ident=output("image","inspect","--format","{{.Id}}",ref)
    if not IMAGE.fullmatch(ident):
        raise ValueError("Required fixture image missing")
    return ident

def guard():
    if output("ps","-aq") or output("volume","ls","-q"):
        raise ValueError("Fixture daemon must have no existing containers or volumes")
    # The caller must independently ensure the selected daemon is disposable.
    # Do not attempt to create or change a Docker context here.

def source_images():
    compose=(ROOT/"apps/order/docker-compose.yml").read_text()
    # Parse only the two immutable image references, not interpolation or secrets.
    pg=re.findall(r"postgres:17-bookworm@sha256:[0-9a-f]{64}",compose)
    storage=re.findall(r"coollabsio/minio:[^\s\x27\x22]+@sha256:[0-9a-f]{64}",compose)
    if not pg or not storage:
        raise ValueError("Pinned fixture images not found in Order compose")
    return {"postgres":image_id(pg[0]),"minio":image_id(storage[0])}

def fixture(root,images):
    payload=private_dir(root/"payload")
    dest=private_dir(root/"archives")
    key=root/"fixture.key"
    key_setup(key)
    revision="1"*40
    checksum="2"*64
    schema=["fixture:"+checksum]
    env={"STORAGE_BUCKET":"order-fixture","MINIO_ROOT_USER":"fixture-root",
         "MINIO_ROOT_PASSWORD":secrets.token_hex(32),"STORAGE_ACCESS_KEY":"fixture-app",
         "STORAGE_SECRET_KEY":secrets.token_hex(32)}
    for name in ("MIGRATOR","CONTROL","TENANT"):
        env[name+"_PASSWORD"]=secrets.token_hex(32)
    # All values are synthetic. Use exact engine images from the repository.
    # This patch is confined to this fixture process; real backup never bypasses
    # staging validation. No production archives, env files or keys are used.
    with patch("staging.staging_for",return_value=root):
        pg_env={"POSTGRES_USER":"postgres","POSTGRES_PASSWORD":secrets.token_hex(32),"POSTGRES_DB":"order"}
        with isolated(docker,"order","pg",images["postgres"],pg_env) as pg:
            def exec_pg(*args,**kwargs):
                return docker("exec","-i","-e","PGTZ=UTC",pg,*args,**kwargs)
            def pg_ready():
                try:
                    exec_pg("pg_isready","-U","postgres","-d","order",stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                    return True
                except subprocess.CalledProcessError:
                    return False
            wait_ready(pg_ready)
            roles="\n".join("CREATE ROLE order_"+k.lower()+" LOGIN PASSWORD '"+env[k+"_PASSWORD"]+"';"
                             for k in ("MIGRATOR","CONTROL","TENANT"))
            sql=roles+"""
CREATE TABLE public._prisma_migrations (migration_name text, checksum text, finished_at timestamptz, rolled_back_at timestamptz);
CREATE TABLE public.menu_items (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, photo_key text NOT NULL);
INSERT INTO public._prisma_migrations VALUES ('fixture','"""+checksum+"""',now(),NULL);
INSERT INTO public.menu_items(photo_key) VALUES ('tenant/menu/fixture');
"""
            exec_pg("psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","order",
                    input=sql.encode(),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            def query(sql):
                return exec_pg("psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","order","-c",sql,
                               text=True,stdout=subprocess.PIPE).stdout.strip()
            def stream_query(sql,stream):
                exec_pg("psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","order","-c",sql,stdout=stream)
            def dump(name,args):
                fd=os.open(payload/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
                with os.fdopen(fd,"wb") as out:
                    exec_pg(*args,stdout=out)
            dump("db-0.dump",("pg_dump","-U","postgres","-Fc","-d","order"))
            dump("globals.sql",("pg_dumpall","-U","postgres","--globals-only"))
            fp=fingerprint(query,stream_query,payload)
        storage_env={k:env[k] for k in ("MINIO_ROOT_USER","MINIO_ROOT_PASSWORD")}
        helper=load_object_helper()
        with isolated(docker,"order","minio",images["minio"],storage_env,("server","/data")) as storage:
            def dc(*args,**kwargs):
                if args[:3]!=("exec","-T","minio"):
                    raise ValueError("Unexpected fixture storage command")
                return docker("exec","-i",storage,*args[3:],**kwargs)
            def storage_ready():
                try:
                    helper.mc(dc,"ready","snapshot",stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                    return True
                except subprocess.CalledProcessError:
                    return False
            wait_ready(storage_ready)
            policy={"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],
                     "Resource":["arn:aws:s3:::order-fixture/*/menu/*"]}]}
            # Provision fixture IAM. No production keys; policy intentionally
            # denies the out-of-scope probe performed by restore_standard.
            script=r'''
set -eu
umask 077
export MC_HOST_snapshot="http://$MINIO_ROOT_USER:$MINIO_ROOT_PASSWORD@127.0.0.1:9000"
read -r user
read -r password
cat > /tmp/fixture-policy.json
mc mb snapshot/order-fixture
mc anonymous set none snapshot/order-fixture
mc admin policy create snapshot fixture-policy /tmp/fixture-policy.json
mc admin user add snapshot "$user" "$password"
mc admin policy attach snapshot fixture-policy --user "$user"
printf '%s' fixture | mc pipe snapshot/order-fixture/tenant/menu/fixture
'''
            data=(env["STORAGE_ACCESS_KEY"]+"\n"+env["STORAGE_SECRET_KEY"]+"\n"+json.dumps(policy)).encode()
            docker("exec","-i",storage,"sh","-ec",script,input=data,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            inventory=object_inventory(helper,dc,env["STORAGE_BUCKET"],payload)
            docker("stop","-t","90",storage,stdout=subprocess.DEVNULL)
            volume=export_volume(docker,storage,payload/"storage-volume.tar")
        release={"revision":revision,"schema":schema}
        write_payload(payload/"release.json",json.dumps(release).encode())
        write_payload(payload/"configuration.env","".join(k+"="+v+"\n" for k,v in env.items()).encode())
        meta={"revision":revision,"schema":schema,"layout":layout("order",env),"images":images,
              "objects":inventory,"fingerprint":fp,"storage_volume":volume}
        archive=publish("order",payload,meta,key,dest)
        result=restore_standard("order",archive,key,dest,docker)
        if result.get("result")!="restore-verified":
            raise ValueError("Fixture restore did not verify")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-empty-disposable-daemon",action="store_true")
    args=parser.parse_args()
    if not args.confirm_empty_disposable_daemon:
        raise SystemExit("Use an empty disposable Docker daemon and explicit confirmation.")
    guard()
    images=source_images()
    with tempfile.TemporaryDirectory(prefix="mumix-fixture-") as tmp:
        fixture(Path(tmp),images)
    guard()
    print("Synthetic Order PostgreSQL/MinIO restore verified; all fixture resources removed.")
if __name__=="__main__":
    try:
        main()
    except (ValueError,OSError,subprocess.SubprocessError,KeyError):
        raise SystemExit("Fixture failed. Review on disposable host; do not activate production backup.") from None
