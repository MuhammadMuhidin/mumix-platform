BEGIN;
ALTER TABLE accounts ADD COLUMN temporary_password_expires_at timestamptz;
UPDATE accounts SET temporary_password_expires_at=clock_timestamp()+interval '24 hours' WHERE must_change_password;
CREATE FUNCTION order_temporary_password_deadline() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT NEW.must_change_password THEN NEW.temporary_password_expires_at=NULL;
 ELSIF TG_OP='INSERT' THEN NEW.temporary_password_expires_at=clock_timestamp()+interval '24 hours';
 ELSIF OLD.password_hash IS DISTINCT FROM NEW.password_hash OR NOT OLD.must_change_password THEN NEW.temporary_password_expires_at=clock_timestamp()+interval '24 hours';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER order_temporary_password_deadline BEFORE INSERT OR UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION order_temporary_password_deadline();
ALTER TABLE accounts ADD CONSTRAINT order_temporary_password_state CHECK (must_change_password = (temporary_password_expires_at IS NOT NULL));
CREATE OR REPLACE FUNCTION principal(p_hash text)
RETURNS TABLE(account_id uuid,role account_role,tenant_id uuid,must_change_password boolean,entitled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT a.id,a.role,a.tenant_id,a.must_change_password,
  (a.role='ADMIN' OR (o.enabled AND o.subscription_end>now()))
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN outlets o ON o.id=a.tenant_id
 WHERE s.token_hash=p_hash AND s.expires_at>now() AND a.active
 AND (NOT a.must_change_password OR a.temporary_password_expires_at>now())
 AND (a.role<>'CASHIER' OR (o.enabled AND o.subscription_end>now()))
 AND (a.role='ADMIN' OR o.enabled)
$$;

COMMIT;
