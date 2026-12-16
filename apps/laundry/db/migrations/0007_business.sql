
-- Session-derived tenant and role. The application sets both context values transaction-locally
-- after resolving a validated token. A tenant ID alone is insufficient to read business rows.
CREATE FUNCTION business_scope(p_tenant uuid,p_write boolean,p_owner boolean,p_employee uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM principal(nullif(current_setting('mumix.session_hash',true),'')) a
 WHERE a.tenant_id=p_tenant AND p_tenant=tenant_scope() AND NOT a.must_change_password
 AND (NOT p_write OR a.entitled) AND (NOT p_owner OR a.role='OWNER')
 AND (p_employee IS NULL OR a.role='OWNER' OR a.account_id=p_employee))
$$;
REVOKE ALL ON FUNCTION business_scope(uuid,boolean,boolean,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business_scope(uuid,boolean,boolean,uuid) TO laundry_tenant;
CREATE FUNCTION business_actor(p_tenant uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM principal(nullif(current_setting('mumix.session_hash',true),'')) a
 WHERE a.account_id=p_actor AND a.tenant_id=p_tenant AND p_tenant=tenant_scope() AND NOT a.must_change_password AND a.entitled)
$$;
REVOKE ALL ON FUNCTION business_actor(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business_actor(uuid,uuid) TO laundry_tenant;
-- The new products use session-derived RLS for control-plane read projections as well.
DROP POLICY tenant_outlet ON outlets;
CREATE POLICY tenant_outlet ON outlets FOR SELECT TO laundry_tenant USING(business_scope(id,false,false));
DROP POLICY tenant_accounts ON accounts;
CREATE POLICY tenant_accounts ON accounts FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
DROP POLICY tenant_subscription ON subscriptions;
CREATE POLICY tenant_subscription ON subscriptions FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,true));
CREATE OR REPLACE FUNCTION lock_operational_outlet(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT business_scope(p_tenant,true,false) THEN RETURN false; END IF;
 PERFORM 1 FROM outlets WHERE id=p_tenant AND enabled AND subscription_end>clock_timestamp() FOR UPDATE;
 RETURN FOUND;
END $$;
CREATE TABLE business_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),
 actor_id uuid NOT NULL,action text NOT NULL CHECK(length(action) BETWEEN 1 AND 100),
 object_id uuid NOT NULL,detail jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE TABLE business_requests (
 tenant_id uuid NOT NULL REFERENCES outlets(id),actor_id uuid NOT NULL,
 operation text NOT NULL CHECK(length(operation) BETWEEN 1 AND 100),key uuid NOT NULL,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 result jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,actor_id,operation,key),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);

ALTER TABLE business_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON business_audit TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON business_audit FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,true));
CREATE POLICY tenant_insert ON business_audit FOR INSERT TO laundry_tenant WITH CHECK(business_actor(tenant_id,actor_id));
GRANT SELECT,INSERT ON business_audit TO laundry_tenant;
ALTER TABLE business_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON business_requests TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON business_requests FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false,actor_id));
CREATE POLICY tenant_insert ON business_requests FOR INSERT TO laundry_tenant WITH CHECK(business_actor(tenant_id,actor_id));
CREATE POLICY tenant_update ON business_requests FOR UPDATE TO laundry_tenant USING(business_actor(tenant_id,actor_id)) WITH CHECK(business_actor(tenant_id,actor_id));
GRANT SELECT,INSERT,UPDATE(result) ON business_requests TO laundry_tenant;

CREATE TABLE laundry_services (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 150),
 unit text NOT NULL CHECK(unit IN ('kg','piece')),price bigint NOT NULL CHECK(price BETWEEN 0 AND 1000000000000),
 duration_minutes int NOT NULL CHECK(duration_minutes BETWEEN 1 AND 43200),active boolean NOT NULL DEFAULT true,UNIQUE(tenant_id,id)
);
CREATE TABLE laundry_customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 150),
 phone text NOT NULL CHECK(length(phone) BETWEEN 8 AND 40),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(tenant_id,id)
);
CREATE TABLE laundry_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),customer_id uuid NOT NULL,created_by uuid NOT NULL,
 status text NOT NULL DEFAULT 'received' CHECK(status IN ('received','processing','ready','collected')),
 token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),total bigint NOT NULL CHECK(total BETWEEN 0 AND 1000000000000),
 created_xid xid8 NOT NULL DEFAULT pg_current_xact_id(),received_at timestamptz NOT NULL DEFAULT now(),due_at timestamptz NOT NULL, note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 UNIQUE(tenant_id,id),FOREIGN KEY(tenant_id,customer_id) REFERENCES laundry_customers(tenant_id,id),
 FOREIGN KEY(tenant_id,created_by) REFERENCES accounts(tenant_id,id),CHECK(due_at>received_at)
);
CREATE TABLE laundry_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),order_id uuid NOT NULL,service_id uuid NOT NULL,
 service_name text NOT NULL CHECK(length(service_name) BETWEEN 1 AND 150),unit text NOT NULL CHECK(unit IN ('kg','piece')),
 quantity int NOT NULL,unit_price bigint NOT NULL CHECK(unit_price BETWEEN 0 AND 1000000000000),
 duration_minutes int NOT NULL CHECK(duration_minutes BETWEEN 1 AND 43200),amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 1000000000000),
 FOREIGN KEY(tenant_id,order_id) REFERENCES laundry_orders(tenant_id,id),FOREIGN KEY(tenant_id,service_id) REFERENCES laundry_services(tenant_id,id),
 CHECK(quantity BETWEEN 1 AND CASE WHEN unit='kg' THEN 1000000 ELSE 1000 END),
 CHECK(amount=CASE WHEN unit='kg' THEN (unit_price*quantity+500)/1000 ELSE unit_price*quantity END)
);
CREATE TABLE laundry_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),order_id uuid NOT NULL,actor_id uuid NOT NULL,
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 1000000000000),method text NOT NULL CHECK(method IN ('cash','bank','qris')),
 reference text NOT NULL DEFAULT '' CHECK(length(reference)<=150),received_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,order_id) REFERENCES laundry_orders(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE INDEX laundry_payments_order ON laundry_payments(tenant_id,order_id);
CREATE TABLE laundry_complaints (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),order_id uuid NOT NULL,actor_id uuid NOT NULL,
 note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,order_id) REFERENCES laundry_orders(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE FUNCTION guard_laundry_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o laundry_orders%ROWTYPE; paid numeric;
BEGIN
 SELECT * INTO STRICT o FROM laundry_orders WHERE tenant_id=NEW.tenant_id AND id=NEW.order_id FOR UPDATE;
 SELECT coalesce(sum(amount),0) INTO paid FROM laundry_payments WHERE tenant_id=NEW.tenant_id AND order_id=NEW.order_id;
 IF o.status='collected' OR paid+NEW.amount>o.total THEN RAISE EXCEPTION 'Invalid payment' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER laundry_payment_guard BEFORE INSERT ON laundry_payments FOR EACH ROW EXECUTE FUNCTION guard_laundry_payment();
CREATE FUNCTION guard_laundry_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT ((OLD.status='received' AND NEW.status='processing') OR (OLD.status='processing' AND NEW.status='ready') OR (OLD.status='ready' AND NEW.status='collected')) THEN RAISE EXCEPTION 'Invalid status transition' USING ERRCODE='23514'; END IF;
 IF NEW.status='collected' AND NEW.total<>(SELECT coalesce(sum(amount),0) FROM laundry_payments WHERE tenant_id=NEW.tenant_id AND order_id=NEW.id) THEN RAISE EXCEPTION 'Unpaid order' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER laundry_status_guard BEFORE UPDATE OF status ON laundry_orders FOR EACH ROW EXECUTE FUNCTION guard_laundry_status();
-- Deferred check guarantees order and line snapshot totals agree at commit.
CREATE FUNCTION verify_laundry_total() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE oid uuid; o laundry_orders%ROWTYPE; n bigint; total_amount numeric; max_duration int;
BEGIN
 IF TG_TABLE_NAME='laundry_orders' THEN oid:=NEW.id; ELSE oid:=NEW.order_id; END IF;
 SELECT * INTO STRICT o FROM laundry_orders WHERE tenant_id=NEW.tenant_id AND id=oid;
 SELECT count(*),coalesce(sum(amount),0),max(duration_minutes) INTO n,total_amount,max_duration FROM laundry_lines WHERE tenant_id=o.tenant_id AND order_id=o.id;
 IF n<1 OR n>100 OR total_amount<>o.total OR o.due_at<>o.received_at+max_duration*interval '1 minute' THEN RAISE EXCEPTION 'Invalid order snapshot' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER laundry_laundry_total AFTER INSERT ON laundry_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_laundry_total();
CREATE CONSTRAINT TRIGGER laundry_line_total AFTER INSERT ON laundry_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_laundry_total();
REVOKE ALL ON FUNCTION guard_laundry_payment(),guard_laundry_status(),verify_laundry_total() FROM PUBLIC;
ALTER TABLE laundry_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_services FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON laundry_services TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON laundry_services FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON laundry_services TO laundry_tenant;
CREATE POLICY tenant_insert ON laundry_services FOR INSERT TO laundry_tenant WITH CHECK(business_scope(tenant_id,true,true));
GRANT INSERT ON laundry_services TO laundry_tenant;
CREATE POLICY tenant_update ON laundry_services FOR UPDATE TO laundry_tenant USING(business_scope(tenant_id,true,true)) WITH CHECK(business_scope(tenant_id,true,true));
GRANT UPDATE(name,price,duration_minutes,active) ON laundry_services TO laundry_tenant;

ALTER TABLE laundry_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_customers FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON laundry_customers TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON laundry_customers FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON laundry_customers TO laundry_tenant;
CREATE POLICY tenant_insert ON laundry_customers FOR INSERT TO laundry_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON laundry_customers TO laundry_tenant;
CREATE POLICY tenant_update ON laundry_customers FOR UPDATE TO laundry_tenant USING(business_scope(tenant_id,true,false)) WITH CHECK(business_scope(tenant_id,true,false));
GRANT UPDATE(name,phone) ON laundry_customers TO laundry_tenant;

ALTER TABLE laundry_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON laundry_orders TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON laundry_orders FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON laundry_orders TO laundry_tenant;
CREATE POLICY tenant_insert ON laundry_orders FOR INSERT TO laundry_tenant WITH CHECK(business_scope(tenant_id,true,false) AND business_actor(tenant_id,created_by));
GRANT INSERT ON laundry_orders TO laundry_tenant;


ALTER TABLE laundry_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON laundry_lines TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON laundry_lines FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON laundry_lines TO laundry_tenant;
CREATE POLICY tenant_insert ON laundry_lines FOR INSERT TO laundry_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON laundry_lines TO laundry_tenant;


ALTER TABLE laundry_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON laundry_payments TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON laundry_payments FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON laundry_payments TO laundry_tenant;
CREATE POLICY tenant_insert ON laundry_payments FOR INSERT TO laundry_tenant WITH CHECK(business_scope(tenant_id,true,false) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON laundry_payments TO laundry_tenant;


ALTER TABLE laundry_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE laundry_complaints FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON laundry_complaints TO laundry_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON laundry_complaints FOR SELECT TO laundry_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON laundry_complaints TO laundry_tenant;
CREATE POLICY tenant_insert ON laundry_complaints FOR INSERT TO laundry_tenant WITH CHECK(business_scope(tenant_id,true,false) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON laundry_complaints TO laundry_tenant;


CREATE POLICY tenant_status_update ON laundry_orders FOR UPDATE TO laundry_tenant USING(business_scope(tenant_id,true,false)) WITH CHECK(business_scope(tenant_id,true,false));
GRANT UPDATE(status) ON laundry_orders TO laundry_tenant;

CREATE FUNCTION guard_laundry_initial_order() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status<>'received' THEN RAISE EXCEPTION 'Invalid initial status' USING ERRCODE='23514'; END IF;
 NEW.created_xid:=pg_current_xact_id();
 RETURN NEW;
END $$;
CREATE TRIGGER laundry_initial_guard BEFORE INSERT ON laundry_orders FOR EACH ROW EXECUTE FUNCTION guard_laundry_initial_order();
CREATE FUNCTION guard_laundry_line() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE s laundry_services%ROWTYPE; o laundry_orders%ROWTYPE;
BEGIN
 SELECT * INTO STRICT o FROM laundry_orders WHERE tenant_id=NEW.tenant_id AND id=NEW.order_id FOR UPDATE;
 SELECT * INTO STRICT s FROM laundry_services WHERE tenant_id=NEW.tenant_id AND id=NEW.service_id;
 IF o.created_xid<>pg_current_xact_id() OR o.status<>'received' OR NOT s.active OR
 (NEW.service_name,NEW.unit,NEW.unit_price,NEW.duration_minutes) IS DISTINCT FROM (s.name,s.unit,s.price,s.duration_minutes) THEN
  RAISE EXCEPTION 'Invalid line snapshot' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER laundry_line_guard BEFORE INSERT ON laundry_lines FOR EACH ROW EXECUTE FUNCTION guard_laundry_line();
REVOKE ALL ON FUNCTION guard_laundry_initial_order(),guard_laundry_line() FROM PUBLIC;
