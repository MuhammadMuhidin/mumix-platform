BEGIN;
CREATE TABLE catalog_usage (
 tenant_id uuid NOT NULL REFERENCES outlets(id),
 kind text NOT NULL CHECK(kind IN ('category','menu','option','table','method')),
 resource_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,kind,resource_id)
);
ALTER TABLE catalog_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY catalog_usage_scope ON catalog_usage FOR SELECT TO order_tenant USING(tenant_id=tenant_scope());
GRANT SELECT ON catalog_usage TO order_tenant;
INSERT INTO catalog_usage SELECT DISTINCT tenant_id,'menu',menu_id FROM order_lines ON CONFLICT DO NOTHING;
INSERT INTO catalog_usage SELECT DISTINCT l.tenant_id,'category',m.category_id FROM order_lines l JOIN menu_items m ON m.tenant_id=l.tenant_id AND m.id=l.menu_id ON CONFLICT DO NOTHING;
INSERT INTO catalog_usage SELECT DISTINCT tenant_id,'option',variant_id FROM order_lines WHERE variant_id IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO catalog_usage SELECT DISTINCT tenant_id,'option',unnest(option_ids) FROM order_lines ON CONFLICT DO NOTHING;
INSERT INTO catalog_usage SELECT DISTINCT tenant_id,'table',table_id FROM orders WHERE table_id IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO catalog_usage SELECT DISTINCT tenant_id,'method',method_id FROM orders WHERE method_id IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO catalog_usage SELECT DISTINCT tenant_id,'method',collection_method_id FROM orders WHERE collection_method_id IS NOT NULL ON CONFLICT DO NOTHING;
-- Older edit audits lacked IDs. Retain existing entries in those outlets conservatively.
DO $$
DECLARE rel text; k text;
BEGIN
 FOR rel,k IN SELECT * FROM (VALUES('categories','category'),('menu_items','menu'),('menu_options','option')) AS v(rel,kind) LOOP
  EXECUTE format('INSERT INTO catalog_usage SELECT tenant_id,%L,id FROM %I WHERE tenant_id IN (SELECT tenant_id FROM audit_events WHERE action=''ORDER_EDITED'') ON CONFLICT DO NOTHING',k,rel);
 END LOOP;
END $$;
CREATE FUNCTION record_line_usage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO catalog_usage VALUES(NEW.tenant_id,'menu',NEW.menu_id) ON CONFLICT DO NOTHING;
 INSERT INTO catalog_usage SELECT NEW.tenant_id,'category',category_id FROM menu_items WHERE tenant_id=NEW.tenant_id AND id=NEW.menu_id ON CONFLICT DO NOTHING;
 IF NEW.variant_id IS NOT NULL THEN INSERT INTO catalog_usage VALUES(NEW.tenant_id,'option',NEW.variant_id) ON CONFLICT DO NOTHING; END IF;
 INSERT INTO catalog_usage SELECT NEW.tenant_id,'option',unnest(NEW.option_ids) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER remember_line_usage AFTER INSERT OR UPDATE ON order_lines FOR EACH ROW EXECUTE FUNCTION record_line_usage();
CREATE FUNCTION record_order_usage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.table_id IS NOT NULL THEN INSERT INTO catalog_usage VALUES(NEW.tenant_id,'table',NEW.table_id) ON CONFLICT DO NOTHING; END IF;
 IF NEW.method_id IS NOT NULL THEN INSERT INTO catalog_usage VALUES(NEW.tenant_id,'method',NEW.method_id) ON CONFLICT DO NOTHING; END IF;
 IF NEW.collection_method_id IS NOT NULL THEN INSERT INTO catalog_usage VALUES(NEW.tenant_id,'method',NEW.collection_method_id) ON CONFLICT DO NOTHING; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER remember_order_usage AFTER INSERT OR UPDATE OF method_id,collection_method_id ON orders FOR EACH ROW EXECUTE FUNCTION record_order_usage();
CREATE FUNCTION remove_catalog_entry(p_hash text,p_kind text,p_id uuid) RETURNS TABLE(photo_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a record; used boolean; n bigint; removed_key text; action_name text;
BEGIN
 SELECT * INTO a FROM principal(p_hash);
 IF NOT FOUND OR a.role<>'OWNER' OR a.must_change_password OR NOT a.entitled OR a.tenant_id IS DISTINCT FROM tenant_scope() THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF NOT lock_operational_outlet(a.tenant_id) THEN RAISE EXCEPTION 'Outlet inactive'; END IF;
 SELECT EXISTS(SELECT 1 FROM catalog_usage u WHERE u.tenant_id=a.tenant_id AND u.kind=p_kind AND u.resource_id=p_id) INTO used;
 CASE p_kind
 WHEN 'category' THEN
  IF EXISTS(SELECT 1 FROM menu_items m WHERE m.tenant_id=a.tenant_id AND m.category_id=p_id AND m.archived_at IS NULL) THEN RAISE EXCEPTION 'Category still has menus'; END IF;
  used:=used OR EXISTS(SELECT 1 FROM menu_items m WHERE m.tenant_id=a.tenant_id AND m.category_id=p_id);
  IF used THEN UPDATE categories SET archived_at=clock_timestamp() WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL;
  ELSE DELETE FROM categories WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL; END IF;
 WHEN 'menu' THEN
  used:=used OR EXISTS(SELECT 1 FROM menu_options v JOIN catalog_usage u ON u.tenant_id=v.tenant_id AND u.kind='option' AND u.resource_id=v.id WHERE v.tenant_id=a.tenant_id AND v.menu_id=p_id);
  IF used THEN UPDATE menu_items SET archived_at=clock_timestamp(),active=false WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL;
  ELSE
   DELETE FROM menu_options WHERE tenant_id=a.tenant_id AND menu_id=p_id;
   DELETE FROM menu_items m WHERE m.tenant_id=a.tenant_id AND m.id=p_id AND m.archived_at IS NULL RETURNING m.photo_key INTO removed_key;
  END IF;
 WHEN 'option' THEN
  IF used THEN UPDATE menu_options SET archived_at=clock_timestamp(),active=false WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL;
  ELSE DELETE FROM menu_options WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL; END IF;
 WHEN 'table' THEN
  IF used THEN UPDATE dining_tables SET archived_at=clock_timestamp(),active=false WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL;
  ELSE DELETE FROM dining_tables WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL; END IF;
 WHEN 'method' THEN
  IF EXISTS(SELECT 1 FROM orders WHERE tenant_id=a.tenant_id AND status='PENDING' AND collection_method_id=p_id) THEN RAISE EXCEPTION 'Collection in progress'; END IF;
  IF used THEN UPDATE payment_methods SET archived_at=clock_timestamp(),active=false WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL;
  ELSE DELETE FROM payment_methods WHERE tenant_id=a.tenant_id AND id=p_id AND archived_at IS NULL; END IF;
 ELSE RAISE EXCEPTION 'Unsupported catalog entry';
 END CASE;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'Catalog entry not found'; END IF;
 action_name:=CASE WHEN used THEN 'CATALOG_ARCHIVED' ELSE 'CATALOG_DELETED' END;
 INSERT INTO audit_events(tenant_id,actor_id,action,details) VALUES(a.tenant_id,a.account_id,action_name,jsonb_build_object('kind',p_kind,'resourceId',p_id));
 RETURN QUERY SELECT removed_key;
END $$;
REVOKE ALL ON FUNCTION record_line_usage(),record_order_usage(),remove_catalog_entry(text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION remove_catalog_entry(text,text,uuid) TO order_tenant;
REVOKE DELETE ON categories,menu_items,menu_options,dining_tables,payment_methods FROM order_tenant;
CREATE OR REPLACE FUNCTION cancel_pending(p_tenant uuid,p_order uuid,p_actor uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE cancelled uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_actor);
 IF NOT lock_operational_outlet(p_tenant) THEN RETURN false; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Cancellation reason required'; END IF;
 UPDATE orders SET status='CANCELLED',cancel_reason=btrim(p_reason),lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND expires_at>clock_timestamp() AND payment_started_at IS NULL
 AND (lock_owner IS NULL OR lock_expires_at<=clock_timestamp()) RETURNING id INTO cancelled;
 IF cancelled IS NOT NULL THEN INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details) VALUES(p_tenant,p_actor,p_order,'ORDER_CANCELLED',jsonb_build_object('reason',btrim(p_reason))); END IF;
 RETURN cancelled IS NOT NULL;
END $$;
-- Remember subscription expiry while a collection needs reconciliation; do not revive it after renewal.
ALTER TABLE orders ADD COLUMN collection_subscription_elapsed boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION close_elapsed_orders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.subscription_end<=clock_timestamp() OR NEW.subscription_end<=clock_timestamp() OR NOT NEW.enabled THEN
  UPDATE orders SET status='EXPIRED',lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL WHERE tenant_id=OLD.id AND status='PENDING' AND payment_started_at IS NULL;
  UPDATE orders SET collection_subscription_elapsed=true WHERE tenant_id=OLD.id AND status='PENDING' AND payment_started_at IS NOT NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION reconcile_no_payment(p_tenant uuid,p_order uuid,p_owner uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE released uuid;
BEGIN
 PERFORM check_cashier(p_tenant,p_owner,false);
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE id=p_owner AND tenant_id=p_tenant AND role='OWNER') THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Reconciliation reason required'; END IF;
 UPDATE orders SET status=CASE WHEN collection_subscription_elapsed OR expires_at<=clock_timestamp() OR NOT EXISTS(SELECT 1 FROM outlets t WHERE t.id=p_tenant AND t.enabled AND t.subscription_end>clock_timestamp()) THEN 'EXPIRED'::order_status ELSE 'PENDING'::order_status END,lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL,payment_started_at=NULL,collection_method_id=NULL,collection_subscription_elapsed=false
 WHERE tenant_id=p_tenant AND id=p_order AND status='PENDING' AND payment_started_at IS NOT NULL AND lock_expires_at<=clock_timestamp() RETURNING id INTO released;
 IF released IS NOT NULL THEN INSERT INTO audit_events(tenant_id,actor_id,order_id,action,details) VALUES(p_tenant,p_owner,p_order,'COLLECTION_NOT_RECEIVED',jsonb_build_object('reason',btrim(p_reason))); END IF;
 RETURN released IS NOT NULL;
END $$;
COMMIT;
