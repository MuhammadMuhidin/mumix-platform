BEGIN;
ALTER TABLE subscriptions ADD COLUMN request_key uuid UNIQUE;
CREATE FUNCTION reconcile_received_payment(p_tenant uuid,p_order uuid,p_owner uuid,p_key uuid,p_tendered bigint,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o orders%ROWTYPE;
BEGIN
 PERFORM check_cashier(p_tenant,p_owner,false);
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE tenant_id=p_tenant AND id=p_owner AND role='OWNER') THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Reconciliation reason required'; END IF;
 SELECT * INTO o FROM orders WHERE tenant_id=p_tenant AND id=p_order FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF o.status='PAID' THEN RETURN o.confirmation_key=p_key AND o.tendered=p_tendered AND EXISTS(SELECT 1 FROM audit_events WHERE tenant_id=p_tenant AND order_id=p_order AND actor_id=p_owner AND action='COLLECTION_RECONCILED'); END IF;
 IF o.status<>'PENDING' OR o.payment_started_at IS NULL OR o.lock_expires_at>clock_timestamp() OR o.collection_method_id IS NULL THEN RETURN false; END IF;
 IF NOT confirm_checkout(p_tenant,p_order,o.lock_owner,o.lock_token_hash,p_key,o.collection_method_id,p_tendered) THEN RETURN false; END IF;
 INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details) VALUES(p_tenant,p_owner,p_order,'COLLECTION_RECONCILED',jsonb_build_object('reason',btrim(p_reason)));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION reconcile_received_payment(uuid,uuid,uuid,uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reconcile_received_payment(uuid,uuid,uuid,uuid,bigint,text) TO order_tenant;
CREATE FUNCTION protect_active_collection() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.enabled AND NOT NEW.enabled AND EXISTS(SELECT 1 FROM orders WHERE tenant_id=OLD.id AND status='PENDING' AND payment_started_at IS NOT NULL) THEN RAISE EXCEPTION 'Outlet cannot be suspended at this time'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION protect_active_collection() FROM PUBLIC;
CREATE TRIGGER guard_suspension BEFORE UPDATE OF enabled ON outlets FOR EACH ROW EXECUTE FUNCTION protect_active_collection();
COMMIT;
