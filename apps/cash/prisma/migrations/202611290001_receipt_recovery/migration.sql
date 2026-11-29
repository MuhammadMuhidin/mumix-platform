BEGIN;
SET LOCAL lock_timeout = '5s';
-- Only an unfinished reservation may be replaced; never modify a finalized receipt.
-- A fresh object ID isolates an old in-flight writer from the replacement.
CREATE FUNCTION guard_receipt_reservation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.tenant_id<>OLD.tenant_id OR NEW.entry_id<>OLD.entry_id THEN
    RAISE EXCEPTION 'immutable receipt owner';
  END IF;
  IF OLD.stored AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'immutable finalized receipt';
  END IF;
  IF (NEW.id,NEW.digest,NEW.mime,NEW.bytes) IS DISTINCT FROM (OLD.id,OLD.digest,OLD.mime,OLD.bytes)
     AND (NEW.id=OLD.id OR NEW.stored OR OLD.stored) THEN
    RAISE EXCEPTION 'replacement requires new pending object identity';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER receipt_reservation_guard BEFORE UPDATE ON receipts
FOR EACH ROW EXECUTE FUNCTION guard_receipt_reservation();
REVOKE ALL ON FUNCTION guard_receipt_reservation() FROM PUBLIC;
GRANT UPDATE(id,digest,mime,bytes) ON receipts TO cash_tenant;
COMMIT;
