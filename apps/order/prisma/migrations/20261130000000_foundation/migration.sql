BEGIN;
-- Operator creates order_control, order_tenant as NOLOGIN roles before this migration.
CREATE TYPE account_role AS ENUM ('ADMIN','OWNER','CASHIER');
CREATE TYPE order_status AS ENUM ('PENDING','PAID','CANCELLED','EXPIRED');
CREATE TYPE order_source AS ENUM ('QR','CASHIER');
CREATE TYPE payment_kind AS ENUM ('CASH','NON_CASH');
CREATE TABLE outlets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 slug text NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 63 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug NOT IN ('admin','api','login','logout','dashboard','owner','cashier','order','orders','health','healthz','assets','static','robots','sitemap','favicon','settings','receipt','receipts','t','www','auth','register','public','member','support','help')),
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
CREATE TABLE outlet_settings (
 tenant_id uuid PRIMARY KEY REFERENCES outlets(id), expiry_minutes int NOT NULL DEFAULT 30 CHECK(expiry_minutes BETWEEN 1 AND 1440),
 paused boolean NOT NULL DEFAULT false,
 service_bps int NOT NULL DEFAULT 0 CHECK(service_bps BETWEEN 0 AND 10000),
 tax_bps int NOT NULL DEFAULT 0 CHECK(tax_bps BETWEEN 0 AND 10000),
 tax_base text NOT NULL DEFAULT 'SUBTOTAL' CHECK(tax_base IN ('SUBTOTAL','SUBTOTAL_WITH_SERVICE')),
 paper_width int NOT NULL DEFAULT 58 CHECK(paper_width IN (58,80))
);
CREATE TABLE opening_hours (
 tenant_id uuid NOT NULL REFERENCES outlets(id), weekday int NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 open_minute int NOT NULL CHECK(open_minute BETWEEN 0 AND 1439), close_minute int NOT NULL CHECK(close_minute BETWEEN 0 AND 1440),
 all_day boolean NOT NULL DEFAULT false, PRIMARY KEY(tenant_id,weekday,open_minute),
 CHECK(all_day OR open_minute<>close_minute)
);
CREATE TABLE categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), archived_at timestamptz, UNIQUE(tenant_id,id)
);
CREATE TABLE menu_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 category_id uuid NOT NULL, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
 description text NOT NULL DEFAULT '', photo_key text, price bigint NOT NULL CHECK(price BETWEEN 0 AND 1000000000000),
 active boolean NOT NULL DEFAULT true, available boolean NOT NULL DEFAULT true, archived_at timestamptz,
 UNIQUE(tenant_id,id), FOREIGN KEY(tenant_id,category_id) REFERENCES categories(tenant_id,id)
);
CREATE TABLE menu_options (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 menu_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('VARIANT','ADDITION')),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), price bigint NOT NULL CHECK(price BETWEEN 0 AND 1000000000000),
 active boolean NOT NULL DEFAULT true, available boolean NOT NULL DEFAULT true, archived_at timestamptz,
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,menu_id,id), FOREIGN KEY(tenant_id,menu_id) REFERENCES menu_items(tenant_id,id)
);
CREATE TABLE dining_tables (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 qr_token_hash text NOT NULL UNIQUE CHECK(qr_token_hash ~ '^[0-9a-f]{64}$'),
 active boolean NOT NULL DEFAULT true, archived_at timestamptz, UNIQUE(tenant_id,id)
);
CREATE TABLE payment_methods (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), kind payment_kind NOT NULL,
 active boolean NOT NULL DEFAULT true, archived_at timestamptz, UNIQUE(tenant_id,id)
);
CREATE TABLE daily_sequences (
 tenant_id uuid NOT NULL REFERENCES outlets(id), business_date date NOT NULL,
 last_number bigint NOT NULL CHECK(last_number>0), PRIMARY KEY(tenant_id,business_date)
);
CREATE TABLE orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 business_date date NOT NULL, number bigint NOT NULL CHECK(number>0),
 table_id uuid, table_name text, source order_source NOT NULL, guest_name text CHECK(length(guest_name)<=100),
 public_token_hash text NOT NULL UNIQUE CHECK(public_token_hash ~ '^[0-9a-f]{64}$'),
 request_key uuid NOT NULL, status order_status NOT NULL DEFAULT 'PENDING',
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 subtotal bigint NOT NULL CHECK(subtotal>=0), service_fee bigint NOT NULL CHECK(service_fee>=0),
 tax bigint NOT NULL CHECK(tax>=0), total bigint NOT NULL CHECK(total BETWEEN 0 AND 1000000000000),
 service_bps int NOT NULL CHECK(service_bps BETWEEN 0 AND 10000),
 tax_bps int NOT NULL CHECK(tax_bps BETWEEN 0 AND 10000), tax_base text NOT NULL CHECK(tax_base IN ('SUBTOTAL','SUBTOTAL_WITH_SERVICE')),
 version int NOT NULL DEFAULT 1 CHECK(version>0),
 lock_owner uuid, lock_token_hash text CHECK(lock_token_hash ~ '^[0-9a-f]{64}$'), lock_expires_at timestamptz,
 payment_started_at timestamptz,
 paid_at timestamptz, paid_by uuid, method_id uuid, method_name text, method_kind payment_kind,
 tendered bigint, change_amount bigint,
 cancel_reason text,
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,business_date,number), UNIQUE(tenant_id,request_key),
 FOREIGN KEY(tenant_id,table_id) REFERENCES dining_tables(tenant_id,id),
 FOREIGN KEY(tenant_id,lock_owner) REFERENCES accounts(tenant_id,id),
 FOREIGN KEY(tenant_id,paid_by) REFERENCES accounts(tenant_id,id),
 FOREIGN KEY(tenant_id,method_id) REFERENCES payment_methods(tenant_id,id),
 CHECK(source<>'QR' OR table_id IS NOT NULL),
 CHECK(expires_at>created_at),
 CHECK(total=subtotal+service_fee+tax),
 CHECK((lock_owner IS NULL AND lock_token_hash IS NULL AND lock_expires_at IS NULL AND payment_started_at IS NULL) OR
       (status='PENDING' AND lock_owner IS NOT NULL AND lock_token_hash IS NOT NULL AND lock_expires_at IS NOT NULL)),
 CHECK((status='PAID' AND paid_at IS NOT NULL AND paid_by IS NOT NULL AND method_id IS NOT NULL AND method_name IS NOT NULL AND method_kind IS NOT NULL AND
        tendered IS NOT NULL AND change_amount IS NOT NULL AND tendered>=total AND change_amount=tendered-total AND
        (method_kind='CASH' OR (tendered=total AND change_amount=0))) OR
       (status<>'PAID' AND paid_at IS NULL AND paid_by IS NULL AND method_id IS NULL AND method_name IS NULL AND method_kind IS NULL AND tendered IS NULL AND change_amount IS NULL)),
 CHECK(status<>'CANCELLED' OR nullif(btrim(cancel_reason),'') IS NOT NULL)
);
CREATE INDEX order_queue ON orders(tenant_id,status,expires_at,created_at);
CREATE INDEX order_reporting ON orders(tenant_id,paid_at) WHERE status='PAID';
CREATE INDEX cashier_reporting ON orders(tenant_id,paid_by,paid_at) WHERE status='PAID';
CREATE TABLE order_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id), order_id uuid NOT NULL,
 menu_id uuid NOT NULL, menu_name text NOT NULL, variant_name text, additions jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(additions)='array'),
 note text CHECK(length(note)<=500), quantity int NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 unit_price bigint NOT NULL CHECK(unit_price BETWEEN 0 AND 1000000000000),
 line_total bigint NOT NULL CHECK(line_total=unit_price*quantity AND line_total<=1000000000000),
 FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id),
 FOREIGN KEY(tenant_id,menu_id) REFERENCES menu_items(tenant_id,id)
);
CREATE INDEX order_lines_parent ON order_lines(tenant_id,order_id);
CREATE TABLE audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES outlets(id),
 actor_id uuid, order_id uuid, action text NOT NULL, details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id),
 FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id)
);
CREATE INDEX audit_tenant ON audit_events(tenant_id,created_at);
-- Preserve permanent outlet URL and transaction identity; all terminal states are immutable.
CREATE FUNCTION protect_outlet_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Outlet cannot be deleted'; END IF;
 IF NEW.id<>OLD.id OR NEW.slug<>OLD.slug THEN RAISE EXCEPTION 'Outlet identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_outlet BEFORE UPDATE OR DELETE ON outlets FOR EACH ROW EXECUTE FUNCTION protect_outlet_identity();
CREATE FUNCTION protect_order_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Orders cannot be deleted'; END IF;
 IF OLD.status<>'PENDING' THEN RAISE EXCEPTION 'Terminal order is immutable'; END IF;
 IF (NEW.id,NEW.tenant_id,NEW.business_date,NEW.number,NEW.request_key,NEW.public_token_hash,NEW.created_at,NEW.source)
 IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.business_date,OLD.number,OLD.request_key,OLD.public_token_hash,OLD.created_at,OLD.source) THEN
  RAISE EXCEPTION 'Order identity is immutable';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_order BEFORE UPDATE OR DELETE ON orders FOR EACH ROW EXECUTE FUNCTION protect_order_identity();
CREATE FUNCTION protect_order_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_status order_status; tid uuid; oid uuid;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.tenant_id,NEW.order_id,NEW.id) IS DISTINCT FROM (OLD.tenant_id,OLD.order_id,OLD.id) THEN RAISE EXCEPTION 'Line identity is immutable'; END IF;
 IF TG_OP='DELETE' THEN tid:=OLD.tenant_id; oid:=OLD.order_id; ELSE tid:=NEW.tenant_id; oid:=NEW.order_id; END IF;
 SELECT status INTO parent_status FROM orders WHERE tenant_id=tid AND id=oid FOR UPDATE;
 IF parent_status IS DISTINCT FROM 'PENDING'::order_status THEN RAISE EXCEPTION 'Order lines require pending order'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_lines BEFORE INSERT OR UPDATE OR DELETE ON order_lines FOR EACH ROW EXECUTE FUNCTION protect_order_lines();
-- Scope is established by the trusted server inside a transaction, never from a client-supplied tenant ID.
CREATE FUNCTION tenant_scope() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('mumix.tenant_id',true),'')::uuid
$$;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO order_control,order_tenant;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_scope() TO order_tenant;
GRANT SELECT,INSERT,UPDATE ON outlets,accounts,plans,subscriptions TO order_control;
GRANT SELECT,INSERT,DELETE ON sessions TO order_control;
GRANT SELECT(id,slug,name,address,contact,timezone,enabled,subscription_end) ON outlets TO order_tenant;
GRANT SELECT(id,tenant_id,username,role,active) ON accounts TO order_tenant;
-- Operational data cannot be queried using order_control.
DO $$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['outlets','accounts','outlet_settings','opening_hours','categories','menu_items','menu_options','dining_tables','payment_methods','daily_sequences','orders','order_lines','audit_events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  IF rel='outlets' THEN
   EXECUTE 'CREATE POLICY tenant_outlet ON outlets FOR SELECT TO order_tenant USING(id=tenant_scope())';
   EXECUTE 'CREATE POLICY control_outlet ON outlets TO order_control USING(true) WITH CHECK(true)';
  ELSIF rel='accounts' THEN
   EXECUTE 'CREATE POLICY tenant_accounts ON accounts FOR SELECT TO order_tenant USING(tenant_id=tenant_scope())';
   EXECUTE 'CREATE POLICY control_accounts ON accounts TO order_control USING(true) WITH CHECK(true)';
  ELSE
   EXECUTE format('CREATE POLICY tenant_only ON %I TO order_tenant USING(tenant_id=tenant_scope()) WITH CHECK(tenant_id=tenant_scope())',rel);
   IF rel='audit_events' THEN
    EXECUTE 'GRANT SELECT,INSERT ON audit_events TO order_tenant';
   ELSIF rel='orders' THEN
    EXECUTE 'GRANT SELECT,INSERT,UPDATE ON orders TO order_tenant';
   ELSE
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO order_tenant',rel);
   END IF;
  END IF;
 END LOOP;
END $$;
-- A single atomic statement allocates daily numbers. Caller sets validated tenant scope and date.
CREATE FUNCTION next_order_number(p_tenant uuid,p_date date) RETURNS bigint LANGUAGE sql AS $$
 INSERT INTO daily_sequences(tenant_id,business_date,last_number) VALUES(p_tenant,p_date,1)
 ON CONFLICT(tenant_id,business_date) DO UPDATE SET last_number=daily_sequences.last_number+1
 RETURNING last_number
$$;
REVOKE ALL ON FUNCTION next_order_number(uuid,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION next_order_number(uuid,date) TO order_tenant;
COMMIT;
