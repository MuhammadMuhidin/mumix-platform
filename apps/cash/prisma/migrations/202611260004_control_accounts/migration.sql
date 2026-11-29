BEGIN;
-- Only the out-of-band migration login can provision an administrator.
CREATE FUNCTION protect_account_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' AND current_user='cash_control' AND NEW.role <> 'CUSTOMER' THEN
  RAISE EXCEPTION 'customer accounts only' USING ERRCODE='42501';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.role<>OLD.role OR NEW.id<>OLD.id) THEN
  RAISE EXCEPTION 'immutable account identity' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_identity BEFORE INSERT OR UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION protect_account_role();
COMMIT;
