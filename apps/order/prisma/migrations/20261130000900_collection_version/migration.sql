BEGIN;
-- Advance before money collection locks order details, including the version.
CREATE OR REPLACE FUNCTION bind_collection_attempt() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.payment_started_at IS NULL AND NEW.payment_started_at IS NOT NULL THEN
  NEW.collection_key := gen_random_uuid();
  NEW.version := OLD.version + 1;
 ELSIF OLD.payment_started_at IS NOT NULL AND NEW.payment_started_at IS NULL THEN
  IF NEW.status='PAID' AND NEW.confirmation_key IS DISTINCT FROM OLD.collection_key THEN
   RAISE EXCEPTION 'Collection attempt changed' USING ERRCODE='40001';
  END IF;
  NEW.collection_key := NULL;
 END IF;
 RETURN NEW;
END $$;
COMMIT;
