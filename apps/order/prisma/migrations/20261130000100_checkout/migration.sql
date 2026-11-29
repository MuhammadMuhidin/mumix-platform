BEGIN;
-- Payment collection is an explicit irreversible boundary. Expired leases with a collection
-- marker require reconciliation; they must not silently transfer to a second cashier.
ALTER TABLE orders ADD COLUMN confirmation_key uuid;
ALTER TABLE orders ADD CONSTRAINT unique_confirmation UNIQUE(tenant_id,confirmation_key);
ALTER TABLE orders ADD CONSTRAINT confirmation_required CHECK((status='PAID')=(confirmation_key IS NOT NULL)) NOT VALID;
-- Initial installation is empty; validation deliberately fails on unconverted paid rows.
ALTER TABLE orders VALIDATE CONSTRAINT confirmation_required;

CREATE FUNCTION check_cashier(p_tenant uuid,p_actor uuid,p_require_active boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF p_tenant IS DISTINCT FROM tenant_scope() THEN RAISE EXCEPTION 'Tenant scope required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE id=p_actor AND tenant_id=p_tenant AND active AND NOT must_change_password AND role IN ('OWNER','CASHIER'))
 THEN RAISE EXCEPTION 'Active cashier required' USING ERRCODE='42501'; END IF;
 IF p_require_active AND NOT EXISTS(SELECT 1 FROM outlets WHERE id=p_tenant AND enabled AND subscription_end>clock_timestamp())
 THEN RAISE EXCEPTION 'Outlet inactive' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION reserve_checkout(p_tenant uuid,p_order uuid,p_actor uuid,p_token_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE acquired uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor);
 IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid lock token'; END IF;
 UPDATE orders SET lock_owner=p_actor,lock_token_hash=p_token_hash,lock_expires_at=clock_timestamp()+interval '2 minutes'
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND expires_at>clock_timestamp()
 AND payment_started_at IS NULL AND
 (lock_owner IS NULL OR lock_expires_at<=clock_timestamp() OR (lock_owner=p_actor AND lock_token_hash=p_token_hash))
 RETURNING id INTO acquired;
 RETURN acquired IS NOT NULL;
END $$;
CREATE FUNCTION release_checkout(p_tenant uuid,p_order uuid,p_actor uuid,p_token_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE released uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor,false);
 UPDATE orders SET lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND lock_owner=p_actor AND lock_token_hash=p_token_hash
 AND payment_started_at IS NULL RETURNING id INTO released;
 RETURN released IS NOT NULL;
END $$;
-- Called BEFORE the UI permits collection of money. A lost connection then requires
-- the original cashier or verified owner reconciliation rather than auto-reassignment.
CREATE FUNCTION begin_collection(p_tenant uuid,p_order uuid,p_actor uuid,p_token_hash text,p_version int)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o orders%ROWTYPE; line_sum numeric; line_count bigint;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor);
 SELECT * INTO o FROM orders WHERE tenant_id=p_tenant AND id=p_order FOR UPDATE;
 IF NOT FOUND OR o.status<>'PENDING' OR o.lock_owner IS DISTINCT FROM p_actor OR o.lock_token_hash IS DISTINCT FROM p_token_hash OR
    o.lock_expires_at<=clock_timestamp() OR o.expires_at<=clock_timestamp() OR o.version<>p_version THEN RETURN false; END IF;
 IF o.payment_started_at IS NOT NULL THEN RETURN true; END IF;
 SELECT sum(line_total),count(*) INTO line_sum,line_count FROM order_lines WHERE tenant_id=p_tenant AND order_id=p_order;
 IF line_count<1 OR line_sum<>o.subtotal THEN RAISE EXCEPTION 'Invalid order totals'; END IF;
 IF o.service_fee<>round(o.subtotal::numeric*o.service_bps/10000) OR
    o.tax<>round((o.subtotal::numeric+CASE WHEN o.tax_base='SUBTOTAL_WITH_SERVICE' THEN o.service_fee ELSE 0 END)*o.tax_bps/10000) THEN
   RAISE EXCEPTION 'Invalid order fees'; END IF;
 IF EXISTS(SELECT 1 FROM order_lines l JOIN menu_items m ON m.tenant_id=l.tenant_id AND m.id=l.menu_id
    WHERE l.tenant_id=p_tenant AND l.order_id=p_order AND (NOT m.active OR NOT m.available OR m.archived_at IS NOT NULL))
 THEN RAISE EXCEPTION 'Menu unavailable'; END IF;
 -- The application must additionally validate each selected variant/addition before collection.
 UPDATE orders SET payment_started_at=clock_timestamp() WHERE id=p_order AND tenant_id=p_tenant;
 RETURN true;
END $$;
CREATE FUNCTION confirm_checkout(p_tenant uuid,p_order uuid,p_actor uuid,p_token_hash text,p_key uuid,p_method uuid,p_tendered bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o orders%ROWTYPE; m payment_methods%ROWTYPE;
BEGIN
 -- Recording a payment already collected before expiry is reconciliation, not new collection.
 PERFORM check_cashier(p_tenant,p_actor,false);
 IF p_key IS NULL OR p_tendered IS NULL THEN RAISE EXCEPTION 'Payment key and amount required'; END IF;
 SELECT * INTO o FROM orders WHERE tenant_id=p_tenant AND id=p_order FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF o.status='PAID' THEN
  RETURN o.confirmation_key=p_key AND o.paid_by=p_actor AND o.method_id=p_method AND o.tendered=p_tendered;
 END IF;
 IF o.status<>'PENDING' OR o.payment_started_at IS NULL OR o.lock_owner IS DISTINCT FROM p_actor OR o.lock_token_hash IS DISTINCT FROM p_token_hash THEN RETURN false; END IF;
 SELECT * INTO m FROM payment_methods WHERE tenant_id=p_tenant AND id=p_method AND active AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment method unavailable'; END IF;
 IF p_tendered<o.total OR p_tendered>1000000000000 OR (m.kind='NON_CASH' AND p_tendered<>o.total) THEN RAISE EXCEPTION 'Invalid tendered amount'; END IF;
 UPDATE orders SET status='PAID',paid_at=clock_timestamp(),paid_by=p_actor,method_id=m.id,method_name=m.name,method_kind=m.kind,
   tendered=p_tendered,change_amount=p_tendered-o.total,confirmation_key=p_key,
   lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL,payment_started_at=NULL
 WHERE id=p_order AND tenant_id=p_tenant;
 INSERT INTO audit_events(tenant_id,actor_id,order_id,action) VALUES(p_tenant,p_actor,p_order,'PAYMENT_CONFIRMED');
 RETURN true;
END $$;
CREATE FUNCTION expire_pending(p_tenant uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE affected bigint;
BEGIN
 IF p_tenant IS DISTINCT FROM tenant_scope() THEN RAISE EXCEPTION 'Tenant scope required' USING ERRCODE='42501'; END IF;
 UPDATE orders o SET status='EXPIRED',lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL
 WHERE tenant_id=p_tenant AND status='PENDING' AND payment_started_at IS NULL
 AND (expires_at<=clock_timestamp() OR NOT EXISTS(SELECT 1 FROM outlets t WHERE t.id=o.tenant_id AND t.enabled AND t.subscription_end>clock_timestamp()));
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected;
END $$;
CREATE FUNCTION cancel_pending(p_tenant uuid,p_order uuid,p_actor uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE cancelled uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor);
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Cancellation reason required'; END IF;
 UPDATE orders SET status='CANCELLED',cancel_reason=btrim(p_reason),lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND payment_started_at IS NULL
 AND (lock_owner IS NULL OR lock_owner=p_actor OR lock_expires_at<=clock_timestamp()) RETURNING id INTO cancelled;
 IF cancelled IS NOT NULL THEN
  INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details) VALUES(p_tenant,p_actor,p_order,'ORDER_CANCELLED',jsonb_build_object('reason',btrim(p_reason)));
 END IF;
 RETURN cancelled IS NOT NULL;
END $$;
CREATE FUNCTION reconcile_no_payment(p_tenant uuid,p_order uuid,p_owner uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE released uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_owner,false);
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE id=p_owner AND tenant_id=p_tenant AND role='OWNER') THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Reconciliation reason required'; END IF;
 UPDATE orders SET lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL,payment_started_at=NULL
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND payment_started_at IS NOT NULL AND lock_expires_at<=clock_timestamp() RETURNING id INTO released;
 IF released IS NOT NULL THEN INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details)
 VALUES(p_tenant,p_owner,p_order,'COLLECTION_NOT_RECEIVED',jsonb_build_object('reason',btrim(p_reason))); END IF;
 RETURN released IS NOT NULL;
END $$;

-- Runtime role may create pending records and edit pre-collection details only.
REVOKE INSERT,UPDATE ON orders FROM order_tenant;
GRANT INSERT(id,tenant_id,business_date,number,table_id,table_name,source,guest_name,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base) ON orders TO order_tenant;
GRANT UPDATE(guest_name,subtotal,service_fee,tax,total,version) ON orders TO order_tenant;
REVOKE DELETE ON daily_sequences FROM order_tenant;
CREATE OR REPLACE FUNCTION protect_order_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Orders cannot be deleted'; END IF;
 IF OLD.status<>'PENDING' THEN RAISE EXCEPTION 'Terminal order is immutable'; END IF;
 IF (NEW.id,NEW.tenant_id,NEW.business_date,NEW.number,NEW.request_key,NEW.public_token_hash,NEW.created_at,NEW.source,NEW.expires_at,NEW.service_bps,NEW.tax_bps,NEW.tax_base,NEW.table_id,NEW.table_name)
 IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.business_date,OLD.number,OLD.request_key,OLD.public_token_hash,OLD.created_at,OLD.source,OLD.expires_at,OLD.service_bps,OLD.tax_bps,OLD.tax_base,OLD.table_id,OLD.table_name) THEN
  RAISE EXCEPTION 'Order identity is immutable';
 END IF;
 IF OLD.payment_started_at IS NOT NULL AND (NEW.guest_name,NEW.subtotal,NEW.service_fee,NEW.tax,NEW.total,NEW.version)
 IS DISTINCT FROM (OLD.guest_name,OLD.subtotal,OLD.service_fee,OLD.tax,OLD.total,OLD.version) THEN RAISE EXCEPTION 'Collection in progress'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION protect_order_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_status order_status; collection timestamptz; tid uuid; oid uuid;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.tenant_id,NEW.order_id,NEW.id) IS DISTINCT FROM (OLD.tenant_id,OLD.order_id,OLD.id) THEN RAISE EXCEPTION 'Line identity is immutable'; END IF;
 IF TG_OP='DELETE' THEN tid:=OLD.tenant_id; oid:=OLD.order_id; ELSE tid:=NEW.tenant_id; oid:=NEW.order_id; END IF;
 SELECT status,payment_started_at INTO parent_status,collection FROM orders WHERE tenant_id=tid AND id=oid FOR UPDATE;
 IF parent_status IS DISTINCT FROM 'PENDING'::order_status THEN RAISE EXCEPTION 'Order lines require pending order'; END IF;
 IF collection IS NOT NULL THEN RAISE EXCEPTION 'Collection in progress'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION check_cashier(uuid,uuid,boolean),reserve_checkout(uuid,uuid,uuid,text),release_checkout(uuid,uuid,uuid,text),begin_collection(uuid,uuid,uuid,text,int),confirm_checkout(uuid,uuid,uuid,text,uuid,uuid,bigint),expire_pending(uuid),cancel_pending(uuid,uuid,uuid,text),reconcile_no_payment(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reserve_checkout(uuid,uuid,uuid,text),release_checkout(uuid,uuid,uuid,text),begin_collection(uuid,uuid,uuid,text,int),confirm_checkout(uuid,uuid,uuid,text,uuid,uuid,bigint),expire_pending(uuid),cancel_pending(uuid,uuid,uuid,text),reconcile_no_payment(uuid,uuid,uuid,text) TO order_tenant;
COMMIT;
