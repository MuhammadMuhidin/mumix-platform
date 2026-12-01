"""Pre-migration protection for four Wedding databases under the native lock."""
import json
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import quote

from archive import private_dir,publish,open_verified,digest
from catalog import register,cleanup,stamp
from jobs import serial_lock
from gate import plan
from migration import normalize,isolated_operator
from monitoring import notify,event
from operation import root_paths,experimental
from restore import IMAGE,verify_history,schema_sql,wait_ready
from staging import staging_for
from restore_daemon import select_restore_docker
from restore_images import required_images, prepared_images
from capacity import pre_snapshot, pre_restore
from volume_snapshot import healthy
from wedding import APP,DOMAINS,WRITERS,active_release,read_config,layout,docker,command,capture_wedding,restore_wedding,media_references
from wedding_revision import git,histories,find_source

def live_data(settings):
    ids=docker("ps","-q","--no-trunc","--filter","label=com.docker.compose.project=wedding",
               text=True,stdout=subprocess.PIPE).stdout.splitlines()
    if not ids:
        raise ValueError("No active Wedding containers")
    rows=json.loads(docker("inspect",*ids,text=True,stdout=subprocess.PIPE).stdout)
    services={}
    for row in rows:
        labels=row["Config"]["Labels"]
        service=labels.get("com.docker.compose.service")
        if labels.get("com.docker.compose.project")!="wedding" or service in services:
            raise ValueError("Unexpected live Wedding identity")
        services[service]=row
    if set(services)!=set(WRITERS)|{"postgres","minio","redis-app","redis-queue"}:
        raise ValueError("Wedding stack not complete")
    tags={s:services[s]["Config"]["Image"] for s in (*WRITERS,"minio")}
    spec=layout("wedding",settings)
    pg=services["postgres"]["Id"]
    actual={}
    for i,domain in enumerate(DOMAINS):
        db=spec["databases"][i]
        def query(sql):
            return docker("exec","-i",pg,"psql","-XqAt","-v","ON_ERROR_STOP=1","-U","wedding_admin","-d",db,
                          "-c",sql,text=True,stdout=subprocess.PIPE).stdout.strip()
        if query("SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL")!="0":
            raise ValueError("Wedding migration pending or failed")
        actual[domain.lower()]=query(schema_sql("order")).splitlines()
        if not actual[domain.lower()]:
            raise ValueError("No applied Wedding migration")
    return services,tags,actual

def migration_plans(target,actual):
    risk=APP/"infra/migration-risk.json"
    policy=json.loads(risk.read_text()) if risk.is_file() else {}
    if not isinstance(policy,dict) or set(policy)-{d.lower() for d in DOMAINS}:
        raise ValueError("Invalid Wedding migration review")
    result={}
    for domain in DOMAINS:
        d=domain.lower()
        files={p.parent.name:p for p in sorted((APP/"services"/(d+"-service")/"prisma/migrations").glob("*/migration.sql"))}
        review=policy.get(d,{})
        p=plan("wedding",target,normalize("order",actual[d]),files,review)
        missing=set(dict(p.desired))-set(dict(p.prior))-set(review)
        if missing or p.risk=="destructive":
            raise ValueError("Wedding migration requires reviewed digest-bound policy")
        result[d]=p
    return result

def target_operator(domain):
    image=command("bash","-ec",'source infra/deploy/build-images.sh; migration_image "$1"',"backup",domain,
                  text=True,stdout=subprocess.PIPE).stdout.strip()
    ident=docker("image","inspect","--format","{{.Id}}",image,text=True,stdout=subprocess.PIPE).stdout.strip()
    if not IMAGE.fullmatch(ident):
        raise ValueError("Target migration image missing")
    return ident

def prepare():
    experimental()
    cfg=APP/".env"
    settings=read_config(cfg)
    target=git("rev-parse","HEAD")
    services,tags,actual=live_data(settings)
    desired=histories(target)
    target_model=json.loads(command("docker","compose","--profile","provision","config","--format","json",
                                    text=True,stdout=subprocess.PIPE).stdout)
    for service in ("postgres","minio","redis-app","redis-queue"):
        image=target_model["services"][service]["image"]
        ident=docker("image","inspect","--format","{{.Id}}",image,text=True,stdout=subprocess.PIPE).stdout.strip()
        if ident!=services[service]["Image"]:
            raise ValueError("Wedding data engine change requires a separate reviewed recovery plan")
    if actual==desired:
        print("Wedding migration protection: no schema change.")
        return
    plans=migration_plans(target,actual)
    source=find_source(target,tags,actual)
    cfg,settings,release=active_release(source)
    root,key,dest,_=root_paths("wedding")
    work=staging_for("wedding")
    rehearsal_required=any(p.needs_rehearsal for p in plans.values())
    images={d:target_operator(d) for d,p in plans.items() if p.needs_backup}
    writers=[services[s]["Id"] for s in WRITERS]
    with serial_lock(root/"serial.lock"):
        restore_docker=select_restore_docker(docker) if rehearsal_required else None
        _,_,rechecked=active_release(source)
        if rechecked!=release:
            raise ValueError("Wedding active release changed before snapshot")
        if rehearsal_required:
            required=required_images("wedding",release,images.values())
            with prepared_images(docker,restore_docker,required,work):
                pass
        pre_snapshot("wedding",work,dest,docker)
        stopped=False
        try:
            with tempfile.TemporaryDirectory(dir=work,prefix=".wedding-migration-") as tmp:
                payload=private_dir(Path(tmp)/"payload")
                stopped=True
                docker("stop","-t","90",*writers,stdout=subprocess.DEVNULL)
                at=stamp()
                meta=capture_wedding("wedding",cfg,release,settings,payload,docker)
                meta.update(kind="pre-migration",created_at=at,target_revision=target)
                archive=publish("wedding",payload,meta,key,dest,workspace=work)
                register("wedding",key,dest,archive,workspace=work)
                sha=digest(archive)
                with open_verified(archive,key,work,"wedding") as (_,manifest):
                    data=manifest["metadata"]
                    if data["schema"]!=actual or data["revision"]!=source or data["target_revision"]!=target:
                        raise ValueError("Wedding archive does not bind active and target revisions")
                if rehearsal_required:
                    def rehearse(pg,pg_exec,bootstrap,spec,values,meta):
                        for i,domain in enumerate(DOMAINS):
                            d=domain.lower()
                            db=spec["databases"][i]
                            if d in images:
                                owner=values[domain+"_DB_USER"]
                                password=values[domain+"_DB_PASSWORD"]
                                url="postgresql://"+quote(owner,safe="")+":"+quote(password,safe="")+"@127.0.0.1:5432/"+quote(db,safe="")+"?schema=public"
                                isolated_operator(restore_docker,"wedding",pg,images[d],{"DATABASE_URL":url})
                            def query(sql):
                                return pg_exec("psql","-XqAt","-h","127.0.0.1","-U",bootstrap,"-d",db,
                                               "-v","ON_ERROR_STOP=1","-c",sql,text=True,stdout=subprocess.PIPE).stdout.strip()
                            verify_history("order",desired[d],query)
                            if d=="media" and not set(media_references(query))<=set(meta["media_references"]):
                                raise ValueError("Migration introduced unverified media references")
                    required=required_images("wedding",meta,images.values())
                    with prepared_images(docker,restore_docker,required,work):
                        pre_restore(archive,work,restore_docker)
                        restore_wedding(archive,key,work,restore_docker,rehearsal=rehearse)
                if digest(archive)!=sha:
                    raise ValueError("Wedding migration archive changed")
                cleanup("wedding",key,dest,archive.name)
                notify(root,event("wedding","backup","ok"))
                print("Wedding pre-migration backup verified:",archive.name)
        except (Exception,SystemExit):
            if stopped:
                docker("start",*writers,stdout=subprocess.DEVNULL)
                wait_ready(lambda:all(healthy(docker,c) for c in writers),seconds=240)
                active_release(source)
            notify(root,event("wedding","backup","failed"))
            raise

if __name__=="__main__":
    try:
        prepare()
    except (Exception,SystemExit):
        raise SystemExit("Wedding experimental migration protection failed; inspect backup status. No production SQL was executed by the protection module.") from None
