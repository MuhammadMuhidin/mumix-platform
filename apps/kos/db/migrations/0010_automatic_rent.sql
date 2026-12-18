-- Automated issuance is narrow: no tenant selection or business details returned.
-- One transaction per bounded batch, same tenant lock as user-driven mutations.
CREATE FUNCTION issue_due_rent() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $rent$
DECLARE t record; inserted record; n integer:=0;
BEGIN
 FOR t IN
  SELECT o.id,o.timezone FROM outlets o
  WHERE o.enabled AND o.subscription_end>clock_timestamp()
    AND EXISTS(SELECT 1 FROM leases l
      CROSS JOIN LATERAL generate_series(0,1200) p(i)
      CROSS JOIN LATERAL (SELECT (l.starts_on+make_interval(months=>p.i*CASE l.cycle WHEN 'monthly' THEN 1 ELSE 12 END))::date AS due_on,
        (l.starts_on+make_interval(months=>(p.i+1)*CASE l.cycle WHEN 'monthly' THEN 1 ELSE 12 END))::date AS ends_on) d
      WHERE l.tenant_id=o.id AND d.due_on<=(clock_timestamp() AT TIME ZONE o.timezone)::date
        AND (l.ends_on IS NULL OR d.ends_on<=l.ends_on)
        AND NOT EXISTS(SELECT 1 FROM rent_invoices i WHERE i.tenant_id=l.tenant_id AND i.lease_id=l.id AND i.period=p.i))
  ORDER BY o.id FOR UPDATE OF o SKIP LOCKED LIMIT 10
 LOOP
  FOR inserted IN
   INSERT INTO rent_invoices(tenant_id,lease_id,period,due_on,ends_on,rent)
   SELECT l.tenant_id,l.id,p.i,d.due_on,d.ends_on,l.rent FROM leases l
    CROSS JOIN LATERAL generate_series(0,1200) p(i)
    CROSS JOIN LATERAL (SELECT (l.starts_on+make_interval(months=>p.i*CASE l.cycle WHEN 'monthly' THEN 1 ELSE 12 END))::date AS due_on,
      (l.starts_on+make_interval(months=>(p.i+1)*CASE l.cycle WHEN 'monthly' THEN 1 ELSE 12 END))::date AS ends_on) d
    WHERE l.tenant_id=t.id AND d.due_on<=(clock_timestamp() AT TIME ZONE t.timezone)::date AND (l.ends_on IS NULL OR d.ends_on<=l.ends_on)
     AND NOT EXISTS(SELECT 1 FROM rent_invoices i WHERE i.tenant_id=l.tenant_id AND i.lease_id=l.id AND i.period=p.i)
    ORDER BY d.due_on,l.id LIMIT 100 ON CONFLICT(tenant_id,lease_id,period) DO NOTHING
    RETURNING id,tenant_id,lease_id,period
  LOOP
   INSERT INTO business_audit(tenant_id,actor_id,action,object_id,detail)
    SELECT inserted.tenant_id,a.id,'rent_generated_automatic',inserted.id,jsonb_build_object('leaseId',inserted.lease_id,'period',inserted.period,'source','system')
    FROM accounts a WHERE a.tenant_id=inserted.tenant_id AND a.role='OWNER';
   n:=n+1;
  END LOOP;
 END LOOP;
 RETURN n;
END;
$rent$;
REVOKE ALL ON FUNCTION issue_due_rent() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION issue_due_rent() TO kos_control;
-- A responsible occupant must appear in the matching lease, including direct SQL writes.
CREATE FUNCTION verify_responsible_occupant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $rent$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lease_occupants WHERE tenant_id=NEW.tenant_id AND lease_id=NEW.id AND occupant_id=NEW.responsible_id) THEN
  RAISE EXCEPTION 'Responsible occupant not in lease' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$rent$;
CREATE CONSTRAINT TRIGGER lease_responsible_check AFTER INSERT ON leases DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_responsible_occupant();
REVOKE ALL ON FUNCTION verify_responsible_occupant() FROM PUBLIC;
