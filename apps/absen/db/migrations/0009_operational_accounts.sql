-- A tenant operator account belongs to exactly one business. Profile provisioning is atomic.
ALTER TABLE accounts ADD COLUMN display_name text NOT NULL DEFAULT '' CHECK(length(btrim(display_name))<=150);
GRANT SELECT(display_name,email_verified_at,password_setup_pending) ON accounts TO absen_tenant;
CREATE FUNCTION provision_employee_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $body$
BEGIN
 IF NEW.role='EMPLOYEE' THEN
  IF length(btrim(NEW.display_name)) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Employee name required' USING ERRCODE='23514'; END IF;
  INSERT INTO employees(tenant_id,account_id,name) VALUES(NEW.tenant_id,NEW.id,NEW.display_name);
 END IF;
 RETURN NEW;
END;
$body$;
REVOKE ALL ON FUNCTION provision_employee_profile() FROM PUBLIC;
CREATE TRIGGER employee_account_profile AFTER INSERT ON accounts FOR EACH ROW EXECUTE FUNCTION provision_employee_profile();
CREATE OR REPLACE FUNCTION principal(p_hash text)
RETURNS TABLE(account_id uuid,role account_role,tenant_id uuid,must_change_password boolean,entitled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $body$
 SELECT a.id,a.role,a.tenant_id,a.must_change_password,
  (a.role='ADMIN' OR (o.enabled AND o.subscription_end>now()))
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN outlets o ON o.id=a.tenant_id
 WHERE s.token_hash=p_hash AND s.expires_at>now() AND a.active AND NOT a.password_setup_pending
 AND (NOT a.must_change_password OR a.temporary_password_expires_at>now())
 AND (a.role='ADMIN' OR (o.enabled AND a.email_verified_at IS NOT NULL))
$body$;
