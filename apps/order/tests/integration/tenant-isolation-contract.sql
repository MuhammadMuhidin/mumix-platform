-- Latest-schema RLS, FK, sequence, immutable outlet and least-privilege checks.
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);

DO $$
BEGIN
 IF (SELECT count(*) FROM outlets)<>1 OR (SELECT count(*) FROM categories)<>1 OR (SELECT count(*) FROM orders)<>1 THEN
  RAISE EXCEPTION 'Tenant isolation failed';
 END IF;
 BEGIN
  INSERT INTO categories(tenant_id,name) VALUES('10000000-0000-4000-8000-000000000002','Denied');
  RAISE EXCEPTION 'Cross-tenant insert accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  INSERT INTO menu_items(tenant_id,category_id,name,price) VALUES('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','Denied',100);
  RAISE EXCEPTION 'Cross-tenant reference accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 IF next_order_number('10000000-0000-4000-8000-000000000001','2026-11-30')<>1 THEN RAISE EXCEPTION 'First daily number incorrect'; END IF;
 IF next_order_number('10000000-0000-4000-8000-000000000001','2026-11-30')<>2 THEN RAISE EXCEPTION 'Daily number did not advance'; END IF;
 IF next_order_number('10000000-0000-4000-8000-000000000001','2026-12-01')<>1 THEN RAISE EXCEPTION 'Daily number did not reset'; END IF;
END $$;
SELECT set_config('mumix.tenant_id','',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM orders) OR EXISTS(SELECT 1 FROM categories) THEN RAISE EXCEPTION 'Unscoped data leaked'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE order_control;
DO $$
BEGIN
 BEGIN
  PERFORM * FROM orders;
  RAISE EXCEPTION 'Platform control can read operational orders';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  UPDATE outlets SET slug='changed' WHERE id='10000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'Immutable outlet slug changed';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Outlet identity is immutable' THEN RAISE; END IF;
 END;
END $$;
ROLLBACK;
