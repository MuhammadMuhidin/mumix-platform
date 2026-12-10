BEGIN;
-- Permit the existing control role to change customer login email only.
CREATE FUNCTION protect_control_email_change() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $email_change$
BEGIN
 IF current_user='cash_control' AND OLD.role<>'CUSTOMER' AND NEW.email IS DISTINCT FROM OLD.email THEN
  RAISE EXCEPTION 'customer email changes only' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$email_change$;
REVOKE ALL ON FUNCTION protect_control_email_change() FROM PUBLIC;
CREATE TRIGGER account_control_email_change BEFORE UPDATE OF email ON accounts
 FOR EACH ROW EXECUTE FUNCTION protect_control_email_change();
GRANT UPDATE(email) ON accounts TO cash_control;
COMMIT;
