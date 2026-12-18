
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
GRANT EXECUTE ON FUNCTION business_scope(uuid,boolean,boolean,uuid) TO absen_tenant;
CREATE FUNCTION business_actor(p_tenant uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM principal(nullif(current_setting('mumix.session_hash',true),'')) a
 WHERE a.account_id=p_actor AND a.tenant_id=p_tenant AND p_tenant=tenant_scope() AND NOT a.must_change_password AND a.entitled)
$$;
REVOKE ALL ON FUNCTION business_actor(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business_actor(uuid,uuid) TO absen_tenant;
-- The new products use session-derived RLS for control-plane read projections as well.
DROP POLICY tenant_outlet ON outlets;
CREATE POLICY tenant_outlet ON outlets FOR SELECT TO absen_tenant USING(business_scope(id,false,false));
DROP POLICY tenant_accounts ON accounts;
CREATE POLICY tenant_accounts ON accounts FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,id));
DROP POLICY tenant_subscription ON subscriptions;
CREATE POLICY tenant_subscription ON subscriptions FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,true));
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
CREATE POLICY migration_owner ON business_audit TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON business_audit FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,true));
CREATE POLICY tenant_insert ON business_audit FOR INSERT TO absen_tenant WITH CHECK(business_actor(tenant_id,actor_id));
GRANT SELECT,INSERT ON business_audit TO absen_tenant;
ALTER TABLE business_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON business_requests TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON business_requests FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,actor_id));
CREATE POLICY tenant_insert ON business_requests FOR INSERT TO absen_tenant WITH CHECK(business_actor(tenant_id,actor_id));
CREATE POLICY tenant_update ON business_requests FOR UPDATE TO absen_tenant USING(business_actor(tenant_id,actor_id)) WITH CHECK(business_actor(tenant_id,actor_id));
GRANT SELECT,INSERT,UPDATE(result) ON business_requests TO absen_tenant;

CREATE TABLE attendance_sites (
 tenant_id uuid PRIMARY KEY REFERENCES outlets(id),latitude double precision NOT NULL CHECK(latitude BETWEEN -90 AND 90),longitude double precision NOT NULL CHECK(longitude BETWEEN -180 AND 180),radius_meters int NOT NULL CHECK(radius_meters BETWEEN 10 AND 1000)
);
CREATE TABLE employees (
 tenant_id uuid NOT NULL REFERENCES outlets(id),account_id uuid NOT NULL,name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 150),
 PRIMARY KEY(tenant_id,account_id),FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id)
);
CREATE TABLE shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),
 start_minute int NOT NULL CHECK(start_minute BETWEEN 0 AND 1439),end_minute int NOT NULL CHECK(end_minute BETWEEN 1 AND 2879),
 active boolean NOT NULL DEFAULT true,UNIQUE(tenant_id,id),CHECK(end_minute>start_minute AND end_minute-start_minute<=1440)
);
CREATE TABLE shift_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),employee_id uuid NOT NULL,shift_id uuid NOT NULL,
 business_date date NOT NULL,starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 UNIQUE(tenant_id,id),UNIQUE(tenant_id,id,employee_id),UNIQUE(tenant_id,employee_id,business_date),
 FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,account_id),FOREIGN KEY(tenant_id,shift_id) REFERENCES shifts(tenant_id,id),
 CHECK(ends_at>starts_at AND ends_at-starts_at<=interval '24 hours')
);
CREATE TABLE attendance_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),assignment_id uuid NOT NULL,employee_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('in','out')),occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,assignment_id,kind),FOREIGN KEY(tenant_id,assignment_id,employee_id) REFERENCES shift_assignments(tenant_id,id,employee_id)
);
CREATE TABLE absence_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),employee_id uuid NOT NULL,assignment_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('permission','sick','leave')),reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(tenant_id,id,employee_id),FOREIGN KEY(tenant_id,assignment_id,employee_id) REFERENCES shift_assignments(tenant_id,id,employee_id)
);
CREATE TABLE absence_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),request_id uuid NOT NULL,employee_id uuid NOT NULL,actor_id uuid NOT NULL,
 approved boolean NOT NULL,note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,request_id),FOREIGN KEY(tenant_id,request_id,employee_id) REFERENCES absence_requests(tenant_id,id,employee_id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
CREATE TABLE attendance_corrections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),assignment_id uuid NOT NULL,employee_id uuid NOT NULL,
 proposed_in timestamptz NOT NULL,proposed_out timestamptz,reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id,employee_id),FOREIGN KEY(tenant_id,assignment_id,employee_id) REFERENCES shift_assignments(tenant_id,id,employee_id),
 CHECK(proposed_out IS NULL OR proposed_out>=proposed_in)
);
CREATE TABLE correction_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES outlets(id),request_id uuid NOT NULL,employee_id uuid NOT NULL,actor_id uuid NOT NULL,
 approved boolean NOT NULL,note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 500),
 previous_in timestamptz,previous_out timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,request_id),FOREIGN KEY(tenant_id,request_id,employee_id) REFERENCES attendance_corrections(tenant_id,id,employee_id),FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id),
 CHECK(previous_out IS NULL OR (previous_in IS NOT NULL AND previous_out>=previous_in))
);
CREATE FUNCTION guard_attendance_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a shift_assignments%ROWTYPE; entered timestamptz; corrected_out timestamptz; corrected boolean;
BEGIN
 SELECT * INTO STRICT a FROM shift_assignments WHERE tenant_id=NEW.tenant_id AND id=NEW.assignment_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM absence_requests r JOIN absence_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=NEW.tenant_id AND r.assignment_id=NEW.assignment_id AND d.approved) THEN RAISE EXCEPTION 'Approved absence' USING ERRCODE='23514'; END IF;
 -- Timestamp is authoritative on the database server, not the browser.
 NEW.occurred_at:=clock_timestamp();
 SELECT r.proposed_in,r.proposed_out INTO entered,corrected_out FROM attendance_corrections r JOIN correction_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=NEW.tenant_id AND r.assignment_id=NEW.assignment_id AND d.approved ORDER BY d.created_at DESC,d.id DESC LIMIT 1;
 corrected:=FOUND;
 IF corrected AND (NEW.kind='in' OR corrected_out IS NOT NULL) THEN RAISE EXCEPTION 'Attendance already corrected' USING ERRCODE='23514'; END IF;
 IF NEW.kind='in' AND NEW.occurred_at>=a.ends_at THEN RAISE EXCEPTION 'Shift ended' USING ERRCODE='23514'; END IF;
 IF NEW.kind='out' THEN
  IF NOT corrected THEN SELECT occurred_at INTO entered FROM attendance_events WHERE tenant_id=NEW.tenant_id AND assignment_id=NEW.assignment_id AND kind='in'; END IF;
  IF entered IS NULL OR entered>NEW.occurred_at THEN RAISE EXCEPTION 'Invalid checkout' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER attendance_event_guard BEFORE INSERT ON attendance_events FOR EACH ROW EXECUTE FUNCTION guard_attendance_event();
REVOKE ALL ON FUNCTION guard_attendance_event() FROM PUBLIC;
ALTER TABLE attendance_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_sites FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON attendance_sites TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON attendance_sites FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON attendance_sites TO absen_tenant;
CREATE POLICY tenant_insert ON attendance_sites FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,true));
GRANT INSERT ON attendance_sites TO absen_tenant;
CREATE POLICY tenant_update ON attendance_sites FOR UPDATE TO absen_tenant USING(business_scope(tenant_id,true,true)) WITH CHECK(business_scope(tenant_id,true,true));
GRANT UPDATE(latitude,longitude,radius_meters) ON attendance_sites TO absen_tenant;

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON employees TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON employees FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,account_id));
GRANT SELECT ON employees TO absen_tenant;
CREATE POLICY tenant_insert ON employees FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,true));
GRANT INSERT ON employees TO absen_tenant;
CREATE POLICY tenant_update ON employees FOR UPDATE TO absen_tenant USING(business_scope(tenant_id,true,true)) WITH CHECK(business_scope(tenant_id,true,true));
GRANT UPDATE(name) ON employees TO absen_tenant;

ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON shifts TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON shifts FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false));
GRANT SELECT ON shifts TO absen_tenant;
CREATE POLICY tenant_insert ON shifts FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,true));
GRANT INSERT ON shifts TO absen_tenant;
CREATE POLICY tenant_update ON shifts FOR UPDATE TO absen_tenant USING(business_scope(tenant_id,true,true)) WITH CHECK(business_scope(tenant_id,true,true));
GRANT UPDATE(name,start_minute,end_minute,active) ON shifts TO absen_tenant;

ALTER TABLE shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON shift_assignments TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON shift_assignments FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,employee_id));
GRANT SELECT ON shift_assignments TO absen_tenant;
CREATE POLICY tenant_insert ON shift_assignments FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,true));
GRANT INSERT ON shift_assignments TO absen_tenant;


ALTER TABLE attendance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_events FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON attendance_events TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON attendance_events FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,employee_id));
GRANT SELECT ON attendance_events TO absen_tenant;
CREATE POLICY tenant_insert ON attendance_events FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,false,employee_id) AND business_actor(tenant_id,employee_id));
GRANT INSERT ON attendance_events TO absen_tenant;


ALTER TABLE absence_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE absence_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON absence_requests TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON absence_requests FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,employee_id));
GRANT SELECT ON absence_requests TO absen_tenant;
CREATE POLICY tenant_insert ON absence_requests FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,false,employee_id) AND business_actor(tenant_id,employee_id));
GRANT INSERT ON absence_requests TO absen_tenant;


ALTER TABLE absence_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE absence_decisions FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON absence_decisions TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON absence_decisions FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,employee_id));
GRANT SELECT ON absence_decisions TO absen_tenant;
CREATE POLICY tenant_insert ON absence_decisions FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,true) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON absence_decisions TO absen_tenant;


ALTER TABLE attendance_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_corrections FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON attendance_corrections TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON attendance_corrections FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,employee_id));
GRANT SELECT ON attendance_corrections TO absen_tenant;
CREATE POLICY tenant_insert ON attendance_corrections FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,false,employee_id) AND business_actor(tenant_id,employee_id));
GRANT INSERT ON attendance_corrections TO absen_tenant;


ALTER TABLE correction_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_decisions FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON correction_decisions TO absen_migrator USING(true) WITH CHECK(true);
CREATE POLICY tenant_read ON correction_decisions FOR SELECT TO absen_tenant USING(business_scope(tenant_id,false,false,employee_id));
GRANT SELECT ON correction_decisions TO absen_tenant;
CREATE POLICY tenant_insert ON correction_decisions FOR INSERT TO absen_tenant WITH CHECK(business_scope(tenant_id,true,true) AND business_actor(tenant_id,actor_id));
GRANT INSERT ON correction_decisions TO absen_tenant;


CREATE FUNCTION guard_absence_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE assignment uuid;
BEGIN
 SELECT assignment_id INTO STRICT assignment FROM absence_requests WHERE tenant_id=NEW.tenant_id AND id=NEW.request_id;
 PERFORM 1 FROM shift_assignments WHERE tenant_id=NEW.tenant_id AND id=assignment FOR UPDATE;
 IF NEW.approved AND (EXISTS(SELECT 1 FROM attendance_events WHERE tenant_id=NEW.tenant_id AND assignment_id=assignment)
 OR EXISTS(SELECT 1 FROM attendance_corrections r JOIN correction_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=NEW.tenant_id AND r.assignment_id=assignment AND d.approved)
 OR EXISTS(SELECT 1 FROM absence_requests r JOIN absence_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=NEW.tenant_id AND r.assignment_id=assignment AND d.approved)) THEN RAISE EXCEPTION 'Attendance already resolved' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER absence_decision_guard BEFORE INSERT ON absence_decisions FOR EACH ROW EXECUTE FUNCTION guard_absence_decision();
CREATE FUNCTION guard_correction_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE r attendance_corrections%ROWTYPE;
BEGIN
 SELECT * INTO STRICT r FROM attendance_corrections WHERE tenant_id=NEW.tenant_id AND id=NEW.request_id;
 PERFORM 1 FROM shift_assignments WHERE tenant_id=NEW.tenant_id AND id=r.assignment_id FOR UPDATE;
 IF NEW.approved AND (r.proposed_in>clock_timestamp() OR r.proposed_out>clock_timestamp() OR EXISTS(SELECT 1 FROM absence_requests ar JOIN absence_decisions d ON d.tenant_id=ar.tenant_id AND d.request_id=ar.id WHERE ar.tenant_id=NEW.tenant_id AND ar.assignment_id=r.assignment_id AND d.approved)) THEN RAISE EXCEPTION 'Invalid attendance correction' USING ERRCODE='23514'; END IF;
 SELECT cr.proposed_in,cr.proposed_out INTO NEW.previous_in,NEW.previous_out FROM attendance_corrections cr JOIN correction_decisions cd ON cd.tenant_id=cr.tenant_id AND cd.request_id=cr.id WHERE cr.tenant_id=NEW.tenant_id AND cr.assignment_id=r.assignment_id AND cd.approved ORDER BY cd.created_at DESC,cd.id DESC LIMIT 1;
 IF NOT FOUND THEN SELECT min(occurred_at) FILTER(WHERE kind='in'),min(occurred_at) FILTER(WHERE kind='out') INTO NEW.previous_in,NEW.previous_out FROM attendance_events WHERE tenant_id=NEW.tenant_id AND assignment_id=r.assignment_id; END IF;
 NEW.created_at:=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER correction_decision_guard BEFORE INSERT ON correction_decisions FOR EACH ROW EXECUTE FUNCTION guard_correction_decision();
REVOKE ALL ON FUNCTION guard_absence_decision(),guard_correction_decision() FROM PUBLIC;
