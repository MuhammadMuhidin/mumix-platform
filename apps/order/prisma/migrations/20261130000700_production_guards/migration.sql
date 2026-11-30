BEGIN;
-- Reconciliation is a verified owner action, not a second login by the original cashier.
-- A password reset/disabled cashier must not strand money already received.
CREATE OR REPLACE FUNCTION reconcile_received_payment(p_tenant uuid,p_order uuid,p_owner uuid,p_key uuid,p_tendered bigint,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o orders%ROWTYPE; m payment_methods%ROWTYPE;
BEGIN
 PERFORM check_cashier(p_tenant,p_owner,false);
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE tenant_id=p_tenant AND id=p_owner AND role='OWNER') THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 OR p_key IS NULL OR p_tendered IS NULL THEN RAISE EXCEPTION 'Verified payment details required'; END IF;
 SELECT * INTO o FROM orders WHERE tenant_id=p_tenant AND id=p_order FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF o.status='PAID' THEN RETURN o.confirmation_key=p_key AND o.tendered=p_tendered AND EXISTS(SELECT 1 FROM audit_events WHERE tenant_id=p_tenant AND order_id=p_order AND actor_id=p_owner AND action='COLLECTION_RECONCILED'); END IF;
 IF o.status<>'PENDING' OR o.payment_started_at IS NULL OR o.lock_expires_at>clock_timestamp() OR o.collection_method_id IS NULL THEN RETURN false; END IF;
 SELECT * INTO m FROM payment_methods WHERE tenant_id=p_tenant AND id=o.collection_method_id FOR SHARE;
 IF NOT FOUND OR p_tendered<o.total OR p_tendered>1000000000000 OR (m.kind='NON_CASH' AND p_tendered<>o.total) THEN RAISE EXCEPTION 'Invalid verified payment'; END IF;
 UPDATE orders SET status='PAID',paid_at=clock_timestamp(),paid_by=o.lock_owner,method_id=m.id,method_name=m.name,method_kind=m.kind,
 tendered=p_tendered,change_amount=p_tendered-o.total,confirmation_key=p_key,lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL,payment_started_at=NULL,collection_method_id=NULL,collection_subscription_elapsed=false
 WHERE id=p_order AND tenant_id=p_tenant;
 INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details) VALUES(p_tenant,p_owner,p_order,'COLLECTION_RECONCILED',jsonb_build_object('reason',btrim(p_reason),'originalCashier',o.lock_owner));
 RETURN true;
END $$;
-- Even a direct catalog UPDATE must not mutate the selected collection method.
CREATE FUNCTION protect_collection_method() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM orders WHERE tenant_id=OLD.tenant_id AND collection_method_id=OLD.id AND status='PENDING' AND payment_started_at IS NOT NULL) THEN RAISE EXCEPTION 'Collection in progress'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_collection_method BEFORE UPDATE OR DELETE ON payment_methods FOR EACH ROW EXECUTE FUNCTION protect_collection_method();
REVOKE ALL ON FUNCTION protect_collection_method() FROM PUBLIC;
CREATE INDEX IF NOT EXISTS order_pending_collection ON orders(tenant_id,collection_method_id) WHERE status='PENDING' AND payment_started_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS order_history_page ON orders(tenant_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS order_session_expiry ON sessions(expires_at);
-- Bounded opportunistic cleanup. No worker or scheduler, no active session deletion.
CREATE FUNCTION prune_order_security_state() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE count_rate integer; count_session integer;
BEGIN
 IF NOT pg_try_advisory_xact_lock(70420311) THEN RETURN 0; END IF;
 DELETE FROM rate_windows WHERE key IN (SELECT key FROM rate_windows WHERE expires_at<=clock_timestamp()-interval '1 hour' ORDER BY expires_at LIMIT 128 FOR UPDATE SKIP LOCKED);
 GET DIAGNOSTICS count_rate=ROW_COUNT;
 DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at<=clock_timestamp()-interval '1 hour' ORDER BY expires_at LIMIT 128 FOR UPDATE SKIP LOCKED);
 GET DIAGNOSTICS count_session=ROW_COUNT;
 RETURN count_rate+count_session;
END $$;
REVOKE ALL ON FUNCTION prune_order_security_state() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION prune_order_security_state() TO order_control;
COMMIT;
