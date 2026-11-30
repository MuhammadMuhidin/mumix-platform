BEGIN;
ALTER TABLE dining_tables ADD COLUMN qr_token text CHECK(qr_token ~ '^[0-9a-f]{64}$');
ALTER TABLE order_lines ADD COLUMN variant_id uuid;
ALTER TABLE order_lines ADD COLUMN option_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE orders ADD COLUMN request_fingerprint text CHECK(request_fingerprint ~ '^[0-9a-f]{64}$');
GRANT INSERT(request_fingerprint) ON orders TO order_tenant;

-- All operational writes serialize against entitlement changes and catalog edits.
CREATE FUNCTION lock_operational_outlet(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF p_tenant IS DISTINCT FROM tenant_scope() THEN RETURN false; END IF;
 PERFORM 1 FROM outlets WHERE id=p_tenant AND enabled AND subscription_end>clock_timestamp() FOR UPDATE;
 RETURN FOUND;
END $$;
-- QR and receipt resolution disclose only the verified tenant/object IDs to the server.
CREATE FUNCTION resolve_table(p_slug text,p_hash text) RETURNS TABLE(tenant_id uuid,table_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT o.id,t.id FROM outlets o JOIN dining_tables t ON t.tenant_id=o.id
 WHERE o.slug=p_slug AND o.enabled AND o.subscription_end>now()
 AND t.qr_token_hash=p_hash AND t.active AND t.archived_at IS NULL
$$;
CREATE FUNCTION resolve_receipt(p_hash text) RETURNS TABLE(tenant_id uuid,order_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT tenant_id,id FROM orders WHERE public_token_hash=p_hash
$$;
CREATE FUNCTION manage_cashier(p_owner_hash text,p_id uuid,p_username text,p_password_hash text,p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a record; target uuid;
BEGIN
 SELECT * INTO a FROM principal(p_owner_hash);
 IF NOT FOUND OR a.role<>'OWNER' OR a.must_change_password OR NOT a.entitled OR a.tenant_id IS DISTINCT FROM tenant_scope() THEN
  RAISE EXCEPTION 'Owner required' USING ERRCODE='42501';
 END IF;
 IF NOT lock_operational_outlet(a.tenant_id) THEN RAISE EXCEPTION 'Outlet inactive'; END IF;
 IF p_id IS NULL THEN
  IF p_password_hash IS NULL OR p_username IS NULL THEN RAISE EXCEPTION 'Credentials required'; END IF;
  INSERT INTO accounts(tenant_id,username,password_hash,role,must_change_password) VALUES(a.tenant_id,p_username,p_password_hash,'CASHIER',true) RETURNING id INTO target;
 ELSE
  UPDATE accounts SET active=p_active,password_hash=coalesce(p_password_hash,password_hash),
   must_change_password=CASE WHEN p_password_hash IS NULL THEN must_change_password ELSE true END
  WHERE tenant_id=a.tenant_id AND id=p_id AND role='CASHIER' RETURNING id INTO target;
  IF target IS NULL THEN RAISE EXCEPTION 'Cashier not found'; END IF;
  IF NOT p_active OR p_password_hash IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM orders WHERE tenant_id=a.tenant_id AND lock_owner=target AND payment_started_at IS NOT NULL AND status='PENDING') THEN RAISE EXCEPTION 'Reconcile collection before disabling or resetting cashier'; END IF;
   DELETE FROM sessions WHERE account_id=target;
  END IF;
 END IF;
 INSERT INTO audit_events(tenant_id,actor_id,action,details) VALUES(a.tenant_id,a.account_id,'CASHIER_MANAGED',jsonb_build_object('cashierId',target));
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION lock_operational_outlet(uuid),resolve_table(text,text),resolve_receipt(text),manage_cashier(text,uuid,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_operational_outlet(uuid),resolve_table(text,text),resolve_receipt(text),manage_cashier(text,uuid,text,text,boolean) TO order_tenant;
CREATE FUNCTION update_outlet_profile(p_hash text,p_name text,p_address text,p_contact text,p_timezone text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a record;
BEGIN
 SELECT * INTO a FROM principal(p_hash);
 IF NOT FOUND OR a.role<>'OWNER' OR a.must_change_password OR NOT a.entitled OR a.tenant_id IS DISTINCT FROM tenant_scope() THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_timezone NOT IN ('Asia/Jakarta','Asia/Makassar','Asia/Jayapura') THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF NOT lock_operational_outlet(a.tenant_id) THEN RAISE EXCEPTION 'Inactive outlet'; END IF;
 UPDATE outlets SET name=p_name,address=p_address,contact=p_contact,timezone=p_timezone WHERE id=a.tenant_id;
END $$;
REVOKE ALL ON FUNCTION update_outlet_profile(text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_outlet_profile(text,text,text,text,text) TO order_tenant;
COMMIT;
