BEGIN;
ALTER TABLE orders ADD COLUMN collection_key uuid;
UPDATE orders SET collection_key=gen_random_uuid() WHERE payment_started_at IS NOT NULL;
ALTER TABLE orders ADD CONSTRAINT collection_key_required
 CHECK ((payment_started_at IS NULL) = (collection_key IS NULL));

-- A collection survives page reloads. A verified release ends that attempt even
-- when the same cashier, browser session and method are used for the next one.
CREATE FUNCTION bind_collection_attempt() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.payment_started_at IS NULL AND NEW.payment_started_at IS NOT NULL THEN
  NEW.collection_key := gen_random_uuid();
 ELSIF OLD.payment_started_at IS NOT NULL AND NEW.payment_started_at IS NULL THEN
  IF NEW.status='PAID' AND NEW.confirmation_key IS DISTINCT FROM OLD.collection_key THEN
   RAISE EXCEPTION 'Collection attempt changed' USING ERRCODE='40001';
  END IF;
  NEW.collection_key := NULL;
  NEW.version := OLD.version + 1;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bind_collection_attempt BEFORE UPDATE OF payment_started_at ON orders
 FOR EACH ROW EXECUTE FUNCTION bind_collection_attempt();
REVOKE ALL ON FUNCTION bind_collection_attempt() FROM PUBLIC;

CREATE FUNCTION reconcile_no_payment(p_tenant uuid,p_order uuid,p_owner uuid,p_key uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM check_cashier(p_tenant,p_owner,false);
 PERFORM 1 FROM orders WHERE tenant_id=p_tenant AND id=p_order AND collection_key=p_key FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN reconcile_no_payment(p_tenant,p_order,p_owner,p_reason);
END $$;
REVOKE ALL ON FUNCTION reconcile_no_payment(uuid,uuid,uuid,text) FROM order_tenant;
REVOKE ALL ON FUNCTION reconcile_no_payment(uuid,uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reconcile_no_payment(uuid,uuid,uuid,uuid,text) TO order_tenant;
COMMIT;
