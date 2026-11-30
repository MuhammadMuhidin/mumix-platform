BEGIN;
ALTER TABLE orders ADD COLUMN collection_method_id uuid;
ALTER TABLE orders ADD FOREIGN KEY(tenant_id,collection_method_id) REFERENCES payment_methods(tenant_id,id);
ALTER TABLE orders ADD CONSTRAINT collection_method_guard CHECK(collection_method_id IS NULL OR (status='PENDING' AND payment_started_at IS NOT NULL));
CREATE FUNCTION start_payment(p_tenant uuid,p_order uuid,p_actor uuid,p_token text,p_version int,p_method uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o orders%ROWTYPE;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor);
 IF NOT lock_operational_outlet(p_tenant) THEN RETURN false; END IF;
 SELECT * INTO o FROM orders WHERE tenant_id=p_tenant AND id=p_order FOR UPDATE;
 IF NOT FOUND OR o.status<>'PENDING' THEN RETURN false; END IF;
 IF o.payment_started_at IS NOT NULL THEN
  RETURN o.lock_owner=p_actor AND o.lock_token_hash=p_token AND o.collection_method_id=p_method;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM payment_methods WHERE tenant_id=p_tenant AND id=p_method AND active AND archived_at IS NULL) THEN RETURN false; END IF;
 -- Validate all selected catalog objects, including category and option membership.
 IF EXISTS(SELECT 1 FROM order_lines l JOIN menu_items m ON m.tenant_id=l.tenant_id AND m.id=l.menu_id
 JOIN categories c ON c.tenant_id=m.tenant_id AND c.id=m.category_id
 WHERE l.tenant_id=p_tenant AND l.order_id=p_order AND (
 c.archived_at IS NOT NULL OR
 (l.variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM menu_options v WHERE v.tenant_id=l.tenant_id AND v.menu_id=l.menu_id AND v.id=l.variant_id AND v.kind='VARIANT' AND v.active AND v.available AND v.archived_at IS NULL)) OR
 EXISTS(SELECT 1 FROM unnest(l.option_ids) AS ids(option_id) WHERE NOT EXISTS(SELECT 1 FROM menu_options a WHERE a.tenant_id=l.tenant_id AND a.menu_id=l.menu_id AND a.id=ids.option_id AND a.kind='ADDITION' AND a.active AND a.available AND a.archived_at IS NULL))
 )) THEN RAISE EXCEPTION 'Selected menu options unavailable'; END IF;
 IF NOT begin_collection(p_tenant,p_order,p_actor,p_token,p_version) THEN RETURN false; END IF;
 UPDATE orders SET collection_method_id=p_method WHERE tenant_id=p_tenant AND id=p_order;
 RETURN true;
END $$;
-- Confirm uses a server-derived lease token, not a client-provided actor or amount snapshot.
CREATE OR REPLACE FUNCTION confirm_checkout(p_tenant uuid,p_order uuid,p_actor uuid,p_token_hash text,p_key uuid,p_method uuid,p_tendered bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o orders%ROWTYPE; m payment_methods%ROWTYPE;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor,false);
 IF p_key IS NULL OR p_tendered IS NULL THEN RAISE EXCEPTION 'Payment key and amount required'; END IF;
 SELECT * INTO o FROM orders WHERE tenant_id=p_tenant AND id=p_order FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF o.status='PAID' THEN RETURN o.confirmation_key=p_key AND o.paid_by=p_actor AND o.method_id=p_method AND o.tendered=p_tendered; END IF;
 IF o.status<>'PENDING' OR o.payment_started_at IS NULL OR o.lock_owner IS DISTINCT FROM p_actor OR o.lock_token_hash IS DISTINCT FROM p_token_hash OR
 o.collection_method_id IS DISTINCT FROM p_method THEN RETURN false; END IF;
 SELECT * INTO m FROM payment_methods WHERE tenant_id=p_tenant AND id=p_method AND active AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment method unavailable'; END IF;
 IF p_tendered<o.total OR p_tendered>1000000000000 OR (m.kind='NON_CASH' AND p_tendered<>o.total) THEN RAISE EXCEPTION 'Invalid tendered amount'; END IF;
 UPDATE orders SET status='PAID',paid_at=clock_timestamp(),paid_by=p_actor,method_id=m.id,method_name=m.name,method_kind=m.kind,
 tendered=p_tendered,change_amount=p_tendered-o.total,confirmation_key=p_key,lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL,payment_started_at=NULL,collection_method_id=NULL
 WHERE id=p_order AND tenant_id=p_tenant;
 INSERT INTO audit_events(tenant_id,actor_id,order_id,action) VALUES(p_tenant,p_actor,p_order,'PAYMENT_CONFIRMED');
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION reconcile_no_payment(p_tenant uuid,p_order uuid,p_owner uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE released uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_owner,false);
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE id=p_owner AND tenant_id=p_tenant AND role='OWNER') THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Reconciliation reason required'; END IF;
 UPDATE orders SET lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL,payment_started_at=NULL,collection_method_id=NULL
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND payment_started_at IS NOT NULL AND lock_expires_at<=clock_timestamp() RETURNING id INTO released;
 IF released IS NOT NULL THEN INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details)
 VALUES(p_tenant,p_owner,p_order,'COLLECTION_NOT_RECEIVED',jsonb_build_object('reason',btrim(p_reason))); END IF;
 RETURN released IS NOT NULL;
END $$;
-- Existing checkout markers without a selected method are intentionally blocked and require review.
REVOKE EXECUTE ON FUNCTION begin_collection(uuid,uuid,uuid,text,int) FROM order_tenant;
REVOKE ALL ON FUNCTION start_payment(uuid,uuid,uuid,text,int,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION start_payment(uuid,uuid,uuid,text,int,uuid) TO order_tenant;
COMMIT;
