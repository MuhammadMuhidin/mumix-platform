#!/usr/bin/env python3
"""Rehearse real product migrations on disposable old and DHI databases.

No production configuration, volumes or credentials are read. All database
passwords are synthetic. Only the public image bundle and its manifest leave CI.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
DHI = {
    16: ("dhi.io/postgres:16.16-alpine3.23@sha256:cd84dc37d063d2b5684224ea16feb486c7d19fcc71631c36e4f3cdf10932f4e1", "mumix-postgres:16.16-alpine3.23-dhi-cd84dc37"),
    17: ("dhi.io/postgres:17.12-alpine3.23@sha256:d07e85f063b584d7e1e53c5c7ba62686a25055e95fec88709b6798a90d7b3420", "mumix-postgres:17.12-alpine3.23-dhi-d07e85f0"),
}
OLD = {16: "postgres:16-alpine", 17: "postgres:17-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7"}
ROLES = {"cash": ("migrator", "control", "tenant", "public"),
         "order": ("migrator", "control", "tenant"),
         "booking": ("migrator", "runtime")}
DOMAINS = ("auth", "order", "invitation", "media")


def run(args, *, capture=False, data=None, env=None, cwd=ROOT, check=True):
    return subprocess.run(args, cwd=cwd, env=env, input=data,
                          stdout=subprocess.PIPE if capture else None,
                          stderr=subprocess.PIPE if capture else None, check=check)


def out(args, **kw):
    return run(args, capture=True, **kw).stdout.decode().strip()


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def password():
    return secrets.token_hex(24)


class Stack:
    def __init__(self, directory, name, product, major, image, root_password, creds, new):
        self.project = name
        self.product = product
        self.major = major
        self.admin = "wedding_admin" if product == "wedding" else "postgres"
        self.root_password = root_password
        self.network = name + "_private"
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("COMPOSE_")}
        self.env["COMPOSE_PROJECT_NAME"] = name
        self.env["COMPOSE_DISABLE_ENV_FILE"] = "1"
        self.env["COMPOSE_FILE"] = str(directory / (name + ".json"))
        self.env["COMPOSE_ENV_FILES"] = "/dev/null"
        env = {"POSTGRES_USER": self.admin, "POSTGRES_PASSWORD": root_password,
               "POSTGRES_DB": "postgres" if product == "wedding" else product,
               "POSTGRES_INITDB_ARGS": "--auth-host=scram-sha-256",
               "POSTGRES_HOST_AUTH_METHOD": "scram-sha-256"}
        volumes = ["data:/var/lib/postgresql" if new else "data:/var/lib/postgresql/data"]
        service = {"image": image, "environment": env, "volumes": volumes,
                   "networks": ["private"], "pull_policy": "never"}
        services = {"postgres": service}
        if product == "wedding":
            runtime_urls = {}
            for domain in DOMAINS:
                owner, db, pw, runtime_pw = creds[domain]
                env.update({domain.upper() + "_DB_USER": owner, domain.upper() + "_DB_NAME": db,
                            domain.upper() + "_DB_PASSWORD": pw})
                runtime_urls[domain] = f"postgresql://{domain}_runtime:{runtime_pw}@postgres:5432/{db}"
            # Config-only service stubs allow the real database-access.sh to
            # resolve its domain mappings. Only postgres is ever started.
            services.update({
                "core": {"image": image, "environment": {"DATABASE_URL": runtime_urls["auth"]}},
                "backend": {"image": image, "environment": {d.upper() + "_DATABASE_URL": runtime_urls[d] for d in DOMAINS if d != "auth"}},
                "worker": {"image": image, "environment": {"DATABASE_URL": runtime_urls["media"]}},
            })
        else:
            for role, pw in creds.items():
                env[role.upper() + "_PASSWORD"] = pw
            volumes.append(str(directory / (product + "-init.sh")) + ":/docker-entrypoint-initdb.d/01-roles.sh:ro")
        model = {"name": name, "services": services, "networks": {"private": {"internal": True}}, "volumes": {"data": {}}}
        Path(self.env["COMPOSE_FILE"]).write_text(json.dumps(model))
        self.owned = False

    def dc(self, *args, **kw):
        return run(["docker", "compose", *args], env=self.env, **kw)

    def start(self):
        for kind in ("ps", "volume"):
            cmd = ["docker", "ps", "-aq"] if kind == "ps" else ["docker", "volume", "ls", "-q"]
            require(not out(cmd + ["--filter", f"label=com.docker.compose.project={self.project}"]), "Unexpected pre-existing fixture")
        self.owned = True
        self.dc("up", "-d", "--no-deps", "--no-build", "postgres")
        db = "postgres" if self.product == "wedding" else self.product
        self.wait(db)
        require(self.sql(db, "SELECT current_setting('server_version_num')::int/10000") == str(self.major), "Wrong major version")
        # Verify that the server, not merely the init process, has started.
        require(self.sql(db, "SELECT count(*) FROM pg_hba_file_rules WHERE error IS NOT NULL OR (type LIKE 'host%' AND auth_method NOT IN ('scram-sha-256','reject'))") == "0", "Unsafe host authentication rules")

    def wait(self, db):
        for _ in range(90):
            p = self.dc("exec", "-T", "-e", "PGPASSWORD=" + self.root_password, "postgres",
                        "psql", "-XAt", "-h", "127.0.0.1", "-U", self.admin, "-d", db, "-c", "SELECT 1",
                        capture=True, check=False)
            if p.returncode == 0 and p.stdout.strip() == b"1":
                return
            time.sleep(2)
        raise RuntimeError("PostgreSQL fixture failed readiness")

    def pg(self, tool, db, *args, **kw):
        # pg_dumpall uses -d for a libpq connection string, not a database
        # name. Its initial database is selected with -l (PostgreSQL 16/17).
        database_flag = "-l" if tool == "pg_dumpall" else "-d"
        try:
            return self.dc("exec", "-T", "-e", "PGPASSWORD=" + self.root_password, "postgres",
                           tool, "-h", "127.0.0.1", "-U", self.admin, database_flag, db, *args, **kw)
        except subprocess.CalledProcessError as exc:
            # Captured stderr was hidden by the original traceback. Report
            # diagnostic text for role export without printing credential-bearing
            # command arguments or any role dump/restore SQL.
            detail = ""
            if tool == "pg_dumpall" and exc.stderr:
                detail = ": " + re.sub(r"(?i)[0-9a-f]{48,}", "[redacted]", exc.stderr.decode(errors="replace").strip())
            raise RuntimeError(f"{self.product}: {tool} on {db} failed (exit {exc.returncode}){detail}") from None

    def sql(self, db, sql):
        return self.pg("psql", db, "-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql, capture=True).stdout.decode().strip()

    def script(self, mode, domain):
        return out(["bash", str(ROOT / "apps/wedding/infra/deploy/database-access.sh"), mode, domain], env=self.env)

    def cleanup(self):
        if self.owned:
            self.dc("down", "--volumes", "--remove-orphans")


def fingerprint(stack, db):
    # Compare the exact contents of every ordinary public table, including
    # migration checksums and seed rows. All records are disposable fixtures.
    tables = stack.sql(db, "SELECT quote_ident(schemaname)||'.'||quote_ident(tablename) FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    require(bool(tables), "No product schema tables")
    result = {}
    for table in tables:
        result[table] = stack.sql(db, f"SELECT count(*)::text||':'||md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM {table} t")
    return result


def auth(stack, db, user, pw, wrong=False):
    p = run(["docker", "run", "--rm", "--network", stack.network, "--entrypoint", "psql",
             "-e", "PGPASSWORD=" + ("wrong-" + pw if wrong else pw), "-e", "PGCONNECT_TIMEOUT=5",
             OLD[stack.major], "-XAt", "-v", "ON_ERROR_STOP=1", "-h", "postgres", "-U", user, "-d", db,
             "-c", "SELECT current_user"], capture=True, check=False)
    if wrong:
        require(p.returncode != 0 and b"password authentication failed" in p.stderr.lower(), "Incorrect password was not rejected by SCRAM")
    else:
        require(p.returncode == 0 and p.stdout.decode().strip() == user, "Product role failed remote login")


def migrate(stack, product, creds, images):
    if product == "wedding":
        for domain in DOMAINS:
            url = stack.script("migration-url", domain)
            run(["docker", "run", "--rm", "--network", stack.network, "-e", "DATABASE_URL=" + url, images[domain]])
            stack.script("verify-exact", domain)
            stack.script("provision", domain)
    else:
        url = f"postgresql://{product}_migrator:{creds['migrator']}@postgres:5432/{product}"
        run(["docker", "run", "--rm", "--network", stack.network, "-e", "MIGRATION_DATABASE_URL=" + url, images[product]])


def build_operators(product, prefix):
    images = {}
    for domain in DOMAINS if product == "wedding" else (product,):
        tag = prefix + ":" + domain
        if product == "wedding":
            run(["docker", "build", "-f", str(ROOT / "apps/wedding/infra/deploy/migrate.Dockerfile"),
                 "-t", tag, str(ROOT / "apps/wedding/services" / (domain + "-service"))])
        else:
            run(["docker", "build", "--target", "operator", "-t", tag, str(ROOT / "apps" / product)])
        images[domain] = tag
    run(["bash", ".github/scripts/scan-images.sh", *images.values()])
    return images


def rehearse(product, major, source_major=None):
    source_major = major if source_major is None else source_major
    require(source_major <= major, "PostgreSQL downgrade is not supported")
    prefix = "mumix-pgrehearsal-" + secrets.token_hex(8)
    root_pw = password()
    if product == "wedding":
        creds = {d: (d + "_owner", d + "_db", password(), password()) for d in DOMAINS}
        dbs = [creds[d][1] for d in DOMAINS]
        logins = [(creds[d][1], d + "_runtime", creds[d][3]) for d in DOMAINS]
    else:
        creds = {role: password() for role in ROLES[product]}
        dbs = [product]
        logins = [(product, product + "_" + role, pw) for role, pw in creds.items()]
    with tempfile.TemporaryDirectory(prefix="mumix-pg-") as temp:
        directory = Path(temp)
        if product != "wedding":
            f = directory / (product + "-init.sh")
            f.write_bytes((ROOT / "apps" / product / "infra/init-db.sh").read_bytes())
            f.chmod(0o555)
        old = Stack(directory, prefix + "-old", product, source_major, OLD[source_major], root_pw, creds, False)
        new = Stack(directory, prefix + "-new", product, major, DHI[major][0], root_pw, creds, True)
        images = {}
        try:
            images = build_operators(product, prefix)
            old.start()
            if product == "wedding":
                for d in DOMAINS:
                    old.script("init", d)
            migrate(old, product, creds, images)
            before = {}
            for db in dbs:
                # An independent marker ensures the restore is not an empty
                # schema-only success and exercises actual sequence state.
                old.sql(db, "CREATE SCHEMA mumix_rehearsal; CREATE TABLE mumix_rehearsal.fixture(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, payload text NOT NULL); INSERT INTO mumix_rehearsal.fixture(payload) VALUES ('restore-proof')")
                before[db] = fingerprint(old, db)
                dump = old.pg("pg_dump", db, "-Fc", capture=True).stdout
                require(bool(dump), "Missing logical database backup")
                (directory / (db + ".dump")).write_bytes(dump)
            roles_db = "postgres"
            roles = old.pg("pg_dumpall", roles_db, "--roles-only", capture=True).stdout.decode()
            old.dc("stop", "postgres")
            new.start()
            if product == "wedding":
                for d in DOMAINS:
                    new.script("init", d)
            # Actual bootstrap creates the known product roles in the target.
            # Preserve all role attributes, memberships, and additional roles
            # from migrations; omit only duplicate CREATE ROLE statements.
            existing = set(new.sql("postgres", "SELECT rolname FROM pg_roles").splitlines())
            role_lines = []
            for line in roles.splitlines():
                m = re.fullmatch(r'CREATE ROLE ([a-zA-Z_][a-zA-Z_0-9]*);', line)
                if m and m.group(1) in existing:
                    continue
                role_lines.append(line)
            new.pg("psql", "postgres", "-X", "-v", "ON_ERROR_STOP=1", data=("\n".join(role_lines) + "\n").encode(), capture=True)
            for db in dbs:
                new.pg("pg_restore", db, "--exit-on-error", "--single-transaction", data=(directory / (db + ".dump")).read_bytes())
                require(fingerprint(new, db) == before[db], "Product data or migration history changed during restore")
                require(new.sql(db, "SELECT payload FROM mumix_rehearsal.fixture WHERE id=1") == "restore-proof", "Fixture row lost")
                require(new.sql(db, "INSERT INTO mumix_rehearsal.fixture(payload) VALUES ('sequence-proof') RETURNING id").splitlines()[0] == "2", "Sequence state lost")
            # Repeat the actual migrators after restore; no pending migration or
            # checksum discrepancy may remain.
            migrate(new, product, creds, images)
            migrate(new, product, creds, images)
            for db in dbs:
                require(fingerprint(new, db) == before[db], "Repeated migrations changed product data")
            for db, user, pw in logins:
                auth(new, db, user, pw)
                auth(new, db, user, pw, wrong=True)
            new.dc("restart", "postgres")
            new.wait(dbs[0])
            for db in dbs:
                require(fingerprint(new, db) == before[db], "Product data changed after restart")
                require(new.sql(db, "SELECT count(*) FROM mumix_rehearsal.fixture") == "2", "Persistent fixture lost")
            # Roll back before admitting any target-side application writes.
            # The source cluster remains untouched throughout the rehearsal.
            new.dc("stop", "postgres")
            old.dc("start", "postgres")
            old.wait(dbs[0])
            for db in dbs:
                require(fingerprint(old, db) == before[db], "Original product data changed during cutover")
                require(old.sql(db, "SELECT count(*) FROM mumix_rehearsal.fixture") == "1", "Original fixture changed")
            for db, user, pw in logins:
                auth(old, db, user, pw)
            print(f"{product}: PostgreSQL {source_major} -> {major}: real schema, role restore, repeated migration, authentication, persistence and original-volume rollback passed", flush=True)
        finally:
            try:
                new.cleanup()
            finally:
                try:
                    old.cleanup()
                finally:
                    for image in images.values():
                        run(["docker", "image", "rm", image], check=False)


def main():
    require(os.environ.get("MUMIX_DISPOSABLE") == "1", "Disposable runner required")
    require(sys.argv[1:] in (["16"], ["17"], ["wedding17"]), "Specify 16, 17 or wedding17")
    selection = sys.argv[1]
    upgrade = selection == "wedding17"
    major = 17 if upgrade else int(selection)
    image, tag = DHI[major]
    run(["docker", "pull", image])
    run(["docker", "pull", OLD[major]])
    run(["bash", ".github/scripts/scan-images.sh", image])
    if upgrade:
        run(["docker", "pull", OLD[16]])
        rehearse("wedding", 17, source_major=16)
    else:
        for product in ("wedding",) if major == 16 else ("cash", "order", "booking"):
            rehearse(product, major)
    # Private CI candidate artifact only. Never push or deploy an image.
    folder = Path(os.environ["RUNNER_TEMP"]) / ("mumix-postgres-" + selection)
    folder.mkdir(mode=0o700, exist_ok=False)
    run(["docker", "tag", image, tag])
    image_id = out(["docker", "image", "inspect", "--format", "{{.Id}}", image])
    require(image_id == out(["docker", "image", "inspect", "--format", "{{.Id}}", tag]), "Image identity mismatch")
    manifest = {"revision": out(["git", "rev-parse", "HEAD"]), "source": image, "local_tag": tag,
                "image_id": image_id, "postgres_major": major, "scope": "candidate-only",
                "rehearsal": selection, "source_major": 16 if upgrade else major}
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    run(["docker", "save", "--output", str(folder / "image.tar"), tag])
    run(["zstd", "-T2", "--rm", str(folder / "image.tar")])
    with (folder / "SHA256SUMS").open("w") as sums:
        subprocess.run(["sha256sum", "manifest.json", "image.tar.zst"], cwd=folder, stdout=sums, check=True)
    print("Candidate bundle created; production migration approval is still required.")


if __name__ == "__main__":
    main()
