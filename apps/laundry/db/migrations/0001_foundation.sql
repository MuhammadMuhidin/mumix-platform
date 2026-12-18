-- Account and subscription schema adapted from Resto foundation; no restaurant tables.
CREATE TYPE account_role AS ENUM ('ADMIN','OWNER','STAFF');
CREATE TABLE outlets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 slug text NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 63 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug NOT IN ('admin','api','login','logout','dashboard','owner','cashier','laundry','orders','health','healthz','assets','static','robots','sitemap','favicon','settings','receipt','receipts','t','www','auth','register','public','member','support','help')),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
 address text NOT NULL DEFAULT '', contact text NOT NULL DEFAULT '',
 timezone text NOT NULL DEFAULT 'Asia/Jakarta', enabled boolean NOT NULL DEFAULT true,
 subscription_end timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid REFERENCES outlets(id),
 username text NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 120 AND username = lower(username)),
 password_hash text NOT NULL,
 role account_role NOT NULL,
 active boolean NOT NULL DEFAULT true,
 must_change_password boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id),
 CHECK ((role='ADMIN') = (tenant_id IS NULL))
);
CREATE UNIQUE INDEX single_owner ON accounts(tenant_id) WHERE role='OWNER';
CREATE TABLE sessions (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[0-9a-f]{64}$'),
 account_id uuid NOT NULL REFERENCES accounts(id),
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX session_account ON sessions(account_id);
CREATE TABLE plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 description text NOT NULL DEFAULT '', duration_days int NOT NULL CHECK(duration_days BETWEEN 1 AND 3660),
 price bigint NOT NULL CHECK(price BETWEEN 0 AND 1000000000000), active boolean NOT NULL DEFAULT true
);
CREATE TABLE subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 plan_id uuid NOT NULL REFERENCES plans(id), plan_name text NOT NULL, duration_days int NOT NULL CHECK(duration_days BETWEEN 1 AND 3660),
 price bigint NOT NULL CHECK(price BETWEEN 0 AND 1000000000000),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 admin_id uuid NOT NULL REFERENCES accounts(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_tenant ON subscriptions(tenant_id,created_at DESC);

CREATE FUNCTION tenant_scope() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('mumix.tenant_id',true),'')::uuid $$;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO laundry_control,laundry_tenant;
GRANT EXECUTE ON FUNCTION tenant_scope() TO laundry_tenant,laundry_migrator;
GRANT SELECT,INSERT,UPDATE ON outlets,accounts,plans,subscriptions TO laundry_control;
GRANT SELECT,INSERT,DELETE ON sessions TO laundry_control;
GRANT SELECT(id,slug,name,address,contact,timezone,enabled,subscription_end) ON outlets TO laundry_tenant;
GRANT SELECT(id,tenant_id,username,role,active) ON accounts TO laundry_tenant;
CREATE TABLE rate_windows (
 key text PRIMARY KEY CHECK(key ~ '^[0-9a-f]{64}$'), expires_at timestamptz NOT NULL,
 hits int NOT NULL CHECK(hits>0)
);
CREATE INDEX rate_windows_expiry ON rate_windows(expires_at);
CREATE TABLE platform_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES accounts(id), action text NOT NULL, resource_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_audit_created ON platform_audit(created_at);
CREATE UNIQUE INDEX single_admin ON accounts(role) WHERE role='ADMIN';
GRANT SELECT,INSERT,UPDATE,DELETE ON rate_windows TO laundry_control;
GRANT SELECT,INSERT ON platform_audit TO laundry_control;
REVOKE UPDATE ON subscriptions FROM laundry_control;
CREATE FUNCTION principal(p_hash text)
RETURNS TABLE(account_id uuid,role account_role,tenant_id uuid,must_change_password boolean,entitled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT a.id,a.role,a.tenant_id,a.must_change_password,
  (a.role='ADMIN' OR (o.enabled AND o.subscription_end>now()))
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN outlets o ON o.id=a.tenant_id
 WHERE s.token_hash=p_hash AND s.expires_at>now() AND a.active
 AND (a.role='ADMIN' OR o.enabled)
$$;
REVOKE ALL ON FUNCTION principal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION principal(text) TO laundry_control,laundry_tenant;

ALTER TABLE outlets ADD CHECK(timezone IN ('Asia/Jakarta','Asia/Pontianak','Asia/Makassar','Asia/Jayapura'));
ALTER TABLE plans ADD COLUMN regular_price bigint CHECK(regular_price IS NULL OR regular_price>price),ADD COLUMN featured boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX single_featured_plan ON plans(featured) WHERE active AND featured;
DO $$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['outlets','accounts','plans','subscriptions','sessions','rate_windows','platform_audit'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY migration_owner ON %I TO laundry_migrator USING(true) WITH CHECK(true)',rel);
  EXECUTE format('CREATE POLICY control_access ON %I TO laundry_control USING(true) WITH CHECK(true)',rel);
 END LOOP;
END $$;
CREATE POLICY tenant_outlet ON outlets FOR SELECT TO laundry_tenant USING(id=tenant_scope());
CREATE POLICY tenant_accounts ON accounts FOR SELECT TO laundry_tenant USING(tenant_id=tenant_scope());
CREATE POLICY tenant_subscription ON subscriptions FOR SELECT TO laundry_tenant USING(tenant_id=tenant_scope());
GRANT SELECT(tenant_id,plan_name,duration_days,starts_at,ends_at) ON subscriptions TO laundry_tenant;
CREATE FUNCTION lock_operational_outlet(p_tenant uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF p_tenant IS DISTINCT FROM tenant_scope() THEN RETURN false; END IF;
 PERFORM 1 FROM outlets WHERE id=p_tenant AND enabled AND subscription_end>clock_timestamp() FOR UPDATE;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lock_operational_outlet(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_operational_outlet(uuid) TO laundry_tenant;
REVOKE ALL ON FUNCTION tenant_scope() FROM PUBLIC;
