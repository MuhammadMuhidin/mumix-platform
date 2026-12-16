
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
GRANT EXECUTE ON FUNCTION business_scope(uuid,boolean,boolean,uuid) TO kos_tenant;
CREATE FUNCTION business_actor(p_tenant uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM principal(nullif(current_setting('mumix.session_hash',true),'')) a
 WHERE a.account_id=p_actor AND a.tenant_id=p_tenant AND p_tenant=tenant_scope() AND NOT a.must_change_password AND a.entitled)
$$;
REVOKE ALL ON FUNCTION business_actor(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business_actor(uuid,uuid) TO kos_tenant;
-- The new products use session-derived RLS for control-plane read projections as well.
DROP POLICY tenant_outlet ON outlets;
CREATE POLICY tenant_outlet ON outlets FOR SELECT TO kos_tenant USING(business_scope(id,false,false));
DROP POLICY tenant_accounts ON accounts;
CREATE POLICY tenant_accounts ON accounts FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
DROP POLICY tenant_subscription ON subscriptions;
CREATE POLICY tenant_subscription ON subscriptions FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,true));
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
CREATE POLICY migration_owner ON business_audit TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON business_audit FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,true));
CREATE POLICY tenant_insert ON business_audit FOR INSERT TO kos_tenant WITH CHECK(business_actor(tenant_id,actor_id));
GRANT SELECT,INSERT ON business_audit TO kos_tenant;
ALTER TABLE business_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON business_requests TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON business_requests FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false,actor_id));
CREATE POLICY tenant_insert ON business_requests FOR INSERT TO kos_tenant WITH CHECK(business_actor(tenant_id,actor_id));
CREATE POLICY tenant_update ON business_requests FOR UPDATE TO kos_tenant USING(business_actor(tenant_id,actor_id)) WITH CHECK(business_actor(tenant_id,actor_id));
GRANT SELECT,INSERT,UPDATE(result) ON business_requests TO kos_tenant;

CREATE TABLE rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=500),monthly_price bigint NOT NULL CHECK(monthly_price BETWEEN 1 AND 1000000000000),
 yearly_price bigint CHECK(yearly_price BETWEEN 1 AND 1000000000000),active boolean NOT NULL DEFAULT true,public_visible boolean NOT NULL DEFAULT false,UNIQUE(tenant_id,id),UNIQUE(tenant_id,name)
);
CREATE TABLE occupants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 150),
 phone text NOT NULL CHECK(length(phone) BETWEEN 8 AND 40),UNIQUE(tenant_id,id)
);
CREATE TABLE leases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),room_id uuid NOT NULL,responsible_id uuid NOT NULL,
 starts_on date NOT NULL,ends_on date,cycle text NOT NULL CHECK(cycle IN ('monthly','yearly')),
 rent bigint NOT NULL CHECK(rent BETWEEN 1 AND 1000000000000),deposit_expected bigint NOT NULL DEFAULT 0 CHECK(deposit_expected BETWEEN 0 AND 1000000000000),
 token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id),FOREIGN KEY(tenant_id,room_id) REFERENCES rooms(tenant_id,id),FOREIGN KEY(tenant_id,responsible_id) REFERENCES occupants(tenant_id,id),
 CHECK(ends_on IS NULL OR ends_on>starts_on)
);
CREATE INDEX leases_room ON leases(tenant_id,room_id,starts_on);
CREATE TABLE lease_occupants (
 tenant_id uuid NOT NULL REFERENCES outlets(id),lease_id uuid NOT NULL,occupant_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,lease_id,occupant_id),FOREIGN KEY(tenant_id,lease_id) REFERENCES leases(tenant_id,id),FOREIGN KEY(tenant_id,occupant_id) REFERENCES occupants(tenant_id,id)
);
ALTER TABLE leases ADD CONSTRAINT lease_responsible_member FOREIGN KEY(tenant_id,id,responsible_id) REFERENCES lease_occupants(tenant_id,lease_id,occupant_id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE rent_invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),lease_id uuid NOT NULL,
 period int NOT NULL CHECK(period BETWEEN 0 AND 1200),due_on date NOT NULL,ends_on date NOT NULL CHECK(ends_on>due_on),
 rent bigint NOT NULL CHECK(rent BETWEEN 0 AND 1000000000000),review_note text CHECK(length(btrim(review_note)) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id),UNIQUE(tenant_id,lease_id,period),FOREIGN KEY(tenant_id,lease_id) REFERENCES leases(tenant_id,id)
);
CREATE TABLE rent_charges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),invoice_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('electricity','water','other')),description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 500),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 1000000000000),
 FOREIGN KEY(tenant_id,invoice_id) REFERENCES rent_invoices(tenant_id,id)
);
CREATE TABLE rent_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),invoice_id uuid NOT NULL,actor_id uuid NOT NULL,
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 1000000000000),method text NOT NULL CHECK(method IN ('cash','bank','qris')),created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,invoice_id) REFERENCES rent_invoices(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE INDEX rent_payments_invoice ON rent_payments(tenant_id,invoice_id);
CREATE TABLE deposit_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),lease_id uuid NOT NULL,actor_id uuid NOT NULL,
 direction text NOT NULL CHECK(direction IN ('received','returned')),amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 1000000000000),
 note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,lease_id) REFERENCES leases(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE TABLE room_complaints (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),lease_id uuid NOT NULL,actor_id uuid NOT NULL,
 note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,lease_id) REFERENCES leases(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE FUNCTION guard_lease_overlap() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM 1 FROM rooms WHERE tenant_id=NEW.tenant_id AND id=NEW.room_id FOR UPDATE;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM rooms WHERE tenant_id=NEW.tenant_id AND id=NEW.room_id AND active) THEN RAISE EXCEPTION 'Inactive room' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM leases l WHERE l.tenant_id=NEW.tenant_id AND l.room_id=NEW.room_id AND l.id<>NEW.id
 AND daterange(l.starts_on,l.ends_on,'[)') && daterange(NEW.starts_on,NEW.ends_on,'[)')) THEN RAISE EXCEPTION 'Overlapping lease' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lease_overlap BEFORE INSERT OR UPDATE OF ends_on ON leases FOR EACH ROW EXECUTE FUNCTION guard_lease_overlap();
CREATE FUNCTION guard_rent_money() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE base bigint; billed numeric; paid numeric;
BEGIN
 SELECT rent INTO STRICT base FROM rent_invoices WHERE tenant_id=NEW.tenant_id AND id=NEW.invoice_id FOR UPDATE;
 SELECT base+coalesce(sum(amount),0) INTO billed FROM rent_charges WHERE tenant_id=NEW.tenant_id AND invoice_id=NEW.invoice_id;
 SELECT coalesce(sum(amount),0) INTO paid FROM rent_payments WHERE tenant_id=NEW.tenant_id AND invoice_id=NEW.invoice_id;
 IF TG_TABLE_NAME='rent_charges' THEN
  IF paid>0 OR billed+NEW.amount>1000000000000 THEN RAISE EXCEPTION 'Invalid charge' USING ERRCODE='23514'; END IF;
 ELSIF paid+NEW.amount>billed THEN RAISE EXCEPTION 'Overpayment' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER rent_charge_guard BEFORE INSERT ON rent_charges FOR EACH ROW EXECUTE FUNCTION guard_rent_money();
CREATE TRIGGER rent_payment_guard BEFORE INSERT ON rent_payments FOR EACH ROW EXECUTE FUNCTION guard_rent_money();
CREATE FUNCTION guard_deposit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE expected bigint; received numeric; returned numeric;
BEGIN
 SELECT deposit_expected INTO STRICT expected FROM leases WHERE tenant_id=NEW.tenant_id AND id=NEW.lease_id FOR UPDATE;
 SELECT coalesce(sum(amount) FILTER(WHERE direction='received'),0),coalesce(sum(amount) FILTER(WHERE direction='returned'),0) INTO received,returned FROM deposit_entries WHERE tenant_id=NEW.tenant_id AND lease_id=NEW.lease_id;
 IF (NEW.direction='received' AND received+NEW.amount>expected) OR (NEW.direction='returned' AND returned+NEW.amount>received) THEN RAISE EXCEPTION 'Invalid deposit' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER deposit_guard BEFORE INSERT ON deposit_entries FOR EACH ROW EXECUTE FUNCTION guard_deposit();
REVOKE ALL ON FUNCTION guard_lease_overlap(),guard_rent_money(),guard_deposit() FROM PUBLIC;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON rooms TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON rooms FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON rooms TO kos_tenant;
CREATE POLICY tenant_insert ON rooms FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,true));
GRANT INSERT ON rooms TO kos_tenant;
CREATE POLICY tenant_update ON rooms FOR UPDATE TO kos_tenant USING(business_scope(tenant_id,true,true)) WITH CHECK(business_scope(tenant_id,true,true));
GRANT UPDATE(name,description,monthly_price,yearly_price,active,public_visible) ON rooms TO kos_tenant;

ALTER TABLE occupants ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupants FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON occupants TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON occupants FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON occupants TO kos_tenant;
CREATE POLICY tenant_insert ON occupants FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON occupants TO kos_tenant;
CREATE POLICY tenant_update ON occupants FOR UPDATE TO kos_tenant USING(business_scope(tenant_id,true,false)) WITH CHECK(business_scope(tenant_id,true,false));
GRANT UPDATE(name,phone) ON occupants TO kos_tenant;

ALTER TABLE leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE leases FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON leases TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON leases FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON leases TO kos_tenant;
CREATE POLICY tenant_insert ON leases FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON leases TO kos_tenant;
CREATE POLICY tenant_update ON leases FOR UPDATE TO kos_tenant USING(business_scope(tenant_id,true,false)) WITH CHECK(business_scope(tenant_id,true,false));
GRANT UPDATE(ends_on) ON leases TO kos_tenant;

ALTER TABLE lease_occupants ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_occupants FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON lease_occupants TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON lease_occupants FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON lease_occupants TO kos_tenant;
CREATE POLICY tenant_insert ON lease_occupants FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON lease_occupants TO kos_tenant;


ALTER TABLE rent_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE rent_invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON rent_invoices TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON rent_invoices FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON rent_invoices TO kos_tenant;
CREATE POLICY tenant_insert ON rent_invoices FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON rent_invoices TO kos_tenant;


ALTER TABLE rent_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE rent_charges FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON rent_charges TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON rent_charges FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON rent_charges TO kos_tenant;
CREATE POLICY tenant_insert ON rent_charges FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false));
GRANT INSERT ON rent_charges TO kos_tenant;


ALTER TABLE rent_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE rent_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON rent_payments TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON rent_payments FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON rent_payments TO kos_tenant;
CREATE POLICY tenant_insert ON rent_payments FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON rent_payments TO kos_tenant;


ALTER TABLE deposit_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON deposit_entries TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON deposit_entries FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON deposit_entries TO kos_tenant;
CREATE POLICY tenant_insert ON deposit_entries FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON deposit_entries TO kos_tenant;


ALTER TABLE room_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_complaints FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON room_complaints TO kos_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON room_complaints FOR SELECT TO kos_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON room_complaints TO kos_tenant;
CREATE POLICY tenant_insert ON room_complaints FOR INSERT TO kos_tenant WITH CHECK(business_scope(tenant_id,true,false) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON room_complaints TO kos_tenant;


CREATE FUNCTION guard_rent_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE l leases%ROWTYPE; months int; expected_start date; expected_end date;
BEGIN
 SELECT * INTO STRICT l FROM leases WHERE tenant_id=NEW.tenant_id AND id=NEW.lease_id FOR UPDATE;
 months:=CASE WHEN l.cycle='monthly' THEN 1 ELSE 12 END;
 expected_start:=(l.starts_on+make_interval(months=>NEW.period*months))::date;
 expected_end:=(l.starts_on+make_interval(months=>(NEW.period+1)*months))::date;
 IF NEW.due_on<>expected_start OR (l.ends_on IS NOT NULL AND expected_start>=l.ends_on) THEN RAISE EXCEPTION 'Invalid rent period' USING ERRCODE='23514'; END IF;
 IF l.ends_on IS NOT NULL AND l.ends_on<expected_end THEN
  IF NEW.ends_on<>l.ends_on OR NEW.review_note IS NULL OR NEW.rent>l.rent THEN RAISE EXCEPTION 'Partial period needs review' USING ERRCODE='23514'; END IF;
 ELSIF NEW.ends_on<>expected_end OR NEW.rent<>l.rent OR NEW.review_note IS NOT NULL THEN
  RAISE EXCEPTION 'Invalid rent snapshot' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER rent_invoice_guard BEFORE INSERT ON rent_invoices FOR EACH ROW EXECUTE FUNCTION guard_rent_invoice();
REVOKE ALL ON FUNCTION guard_rent_invoice() FROM PUBLIC;
