"""Read-only PostgreSQL security inventory against the Cash reference contract.

No application rows, passwords, URLs, environment dumps or policy expressions.
Catalog checks are not adversarial integration tests. No mutations.
"""
import argparse
import json
import re
import subprocess

PRODUCTS = ("landing", "order", "booking", "cash", "kos", "laundry", "absen")
CONTRACTS = {
    "order": ("order_migrator", ("order_control", "order_tenant"),
              "outlets accounts outlet_settings opening_hours categories menu_items menu_options dining_tables payment_methods daily_sequences orders order_lines audit_events catalog_usage photo_cleanup subscriptions".split()),
    "booking": ("booking_migrator", ("booking_control", "booking_tenant", "booking_public"),
                "services resources service_resources service_sessions session_resources blocks payment_methods bookings reschedules allocations payment_proofs operator_evidence ledger refund_obligations cancellation_requests idempotency media_assets".split()),
    "cash": ("cash_migrator", ("cash_control", "cash_tenant", "cash_public"),
             "profiles slug_registry tenant_audit_events members memberships categories ledger_entries contribution_types contribution_rates invoices finance_requests receipts payments payment_allocations proof_tokens payment_proofs public_entries proof_invoice_items invoice_bookings".split()),
}
BUSINESS_TABLES = {
    "kos": "rooms occupants leases lease_occupants rent_invoices rent_charges rent_payments deposit_entries room_complaints",
    "laundry": "laundry_services laundry_customers laundry_orders laundry_lines laundry_payments laundry_complaints",
    "absen": "attendance_sites employees shifts shift_assignments attendance_events absence_requests absence_decisions attendance_corrections correction_decisions",
}
for product, tables in BUSINESS_TABLES.items():
    CONTRACTS[product] = (product+"_migrator", (product+"_control", product+"_tenant"),
                          ("outlets accounts plans subscriptions sessions rate_windows platform_audit business_audit business_requests "+tables).split())
CONTAINER = re.compile(r"[a-f0-9]{64}")
# Fixed, catalog-only query. Never return policy expressions (which could contain literals).
SQL = """
BEGIN READ ONLY;
SELECT json_build_object(
 'roles', (SELECT coalesce(json_agg(json_build_object(
  'name',r.rolname,'login',r.rolcanlogin,
  'unsafe',r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication,
  'schema_create',has_schema_privilege(r.oid,'public','CREATE'),
  'memberships', (SELECT coalesce(json_agg(g.rolname),'[]'::json) FROM pg_roles g
                   WHERE g.oid<>r.oid AND pg_has_role(r.oid,g.oid,'MEMBER'))
  )), '[]'::json) FROM pg_roles r WHERE r.rolname=ANY(string_to_array(:'roles',','))),
 'legacy_disabled',NOT EXISTS(SELECT FROM pg_roles r WHERE rolname='booking_runtime' AND
    (rolcanlogin OR has_database_privilege(r.oid,current_database(),'CONNECT') OR has_schema_privilege(r.oid,'public','USAGE'))),
 'unsafe_definers',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid
    WHERE n.nspname IN ('public','booking_api') AND p.prosecdef AND
     (pg_get_userbyid(p.proowner) <> 'booking_migrator'
      OR NOT coalesce(p.proconfig && ARRAY['search_path=pg_catalog, public, pg_temp','search_path=pg_catalog, public'],false)
      OR EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl WHERE acl.grantee=0))),
 'tables', (SELECT coalesce(json_agg(json_build_object(
  'name',c.relname,'owner',pg_get_userbyid(c.relowner),
  'enabled',c.relrowsecurity,'forced',c.relforcerowsecurity,
  'tenant_policy',EXISTS(SELECT FROM pg_policy p JOIN pg_roles r ON p.polroles=ARRAY[r.oid]
     WHERE p.polrelid=c.oid AND p.polname='booking_tenant_scope' AND r.rolname='booking_tenant'
      AND p.polqual IS NOT NULL AND p.polwithcheck IS NOT NULL),
  'policies',(SELECT count(*) FROM pg_policy p WHERE p.polrelid=c.oid),
  'direct_grants',(SELECT coalesce(json_agg(r.rolname),'[]'::json) FROM pg_roles r
    WHERE r.rolname=ANY(string_to_array(:'roles',','))
      AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
           OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  )), '[]'::json)
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p')
    AND c.relname=ANY(string_to_array(:'tables',',')))
);
ROLLBACK;
"""
# Expand names solely inside the verified container. The environment is not printed.
SCRIPT = '''
set -eu
domain=$1
roles=$2
tables=$3
case "$domain" in
 single) db=$POSTGRES_DB;;
 *) exit 2;;
esac
exec psql -X -qAt -w -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$db" -v roles="$roles" -v tables="$tables"
'''


def command(args, data=None):
    return subprocess.run(args, input=data, capture_output=True, text=True, check=True, timeout=30).stdout.strip()


def container_id(product, run=command):
    result = run(["docker", "container", "inspect", "--format",
                  '{{.Id}} {{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}} {{.State.Running}}',
                  product + "-postgres"]).split()
    if len(result)!=4 or not CONTAINER.fullmatch(result[0]) or result[1:]!=[product,"postgres","true"]:
        raise ValueError("database container identity mismatch")
    return result[0]


def evaluate(product, domain, data, owner, runtime, tables):
    checks = []
    def add(name, good, reason):
        checks.append({"check": name, "status": "PASS" if good else "FAIL", "reason": reason})
    roles = {row["name"]: row for row in data["roles"]}
    relations = {row["name"]: row for row in data["tables"]}
    if owner is None:
        owners = set(roles) - set(runtime)
        owner = next(iter(owners)) if len(owners)==1 else None
    for role in ((owner,) + runtime):
        row = roles.get(role, {})
        add("role:"+str(role), bool(row.get("login") and row.get("unsafe") is False),
            "login and no elevated PostgreSQL privileges")
        if role in runtime:
            add("boundary:"+role, bool(owner and row.get("schema_create") is False
                                       and row.get("memberships")==[]),
                "no schema CREATE or inherited roles")
    for table in tables:
        row = relations.get(table, {})
        add("rls:"+table, bool(owner and row.get("owner")==owner and row.get("enabled") is True
                               and row.get("forced") is True and row.get("policies",0)>0),
            "expected owner, ENABLE/FORCE RLS and policy present")
        if product=="booking":
            grants=set(row.get("direct_grants",[]))
            add("control-public:"+table, bool(row and row.get("tenant_policy") is True
                                               and "booking_tenant" in grants
                                               and not {"booking_control","booking_public"} & grants),
                "tenant-only business table grant and scoped policy")
        if product=="cash":
            add("control-public:"+table, bool(row and not {"cash_control","cash_public"} & set(row["direct_grants"])),
                "no direct control/public table grant")
        if product in BUSINESS_TABLES and table in ("business_audit","business_requests",*BUSINESS_TABLES[product].split()):
            add("control:"+table, bool(row and product+"_control" not in row["direct_grants"]),
                "no direct control business table grant")
        if product=="order" and table not in ("outlets","accounts","subscriptions"):
            add("control:"+table, bool(row and "order_control" not in row["direct_grants"]),
                "no direct control business table grant")
    if product == "booking":
        add("role-separation",set(runtime)=={"booking_control","booking_tenant","booking_public"}
            and set(runtime).issubset(roles) and data.get("legacy_disabled") is True,
            "independent runtime identities, legacy login and grants retired")
        add("definer-boundary",data.get("unsafe_definers")==0,
            "trusted function owner, fixed search path and no PUBLIC execution")
    return {"product":product,"domain":domain,"status":"FAIL" if any(c["status"]=="FAIL" for c in checks) else "PASS",
            "checks":checks,"scope":"catalog and direct grants only; runtime behavior requires integration tests"}


def collect(product, run=command):
    if product=="landing":
        return [{"product":product,"status":"PASS","scope":"no database"}]
    try:
        cid=container_id(product,run)
        targets=[("single",*CONTRACTS[product])]
        results=[]
        for domain,owner,runtime,tables in targets:
            roles=",".join(((owner,) if owner else ()) + runtime)
            data=json.loads(run(["docker","exec","-i",cid,"sh","-ec",SCRIPT,"security-audit",
                                 domain,roles,",".join(tables)],SQL))
            results.append(evaluate(product,domain,data,owner,runtime,tables))
        return results
    except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError):
        return [{"product":product,"status":"FAIL","reason":"database inventory unavailable or invalid"}]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product",choices=(*PRODUCTS,"all"))
    args=parser.parse_args()
    rows=[row for product in PRODUCTS if args.product in (product,"all") for row in collect(product)]
    print(json.dumps({"checks":rows},indent=2))
    return int(any(row["status"]=="FAIL" for row in rows))


if __name__=="__main__":
    raise SystemExit(main())
