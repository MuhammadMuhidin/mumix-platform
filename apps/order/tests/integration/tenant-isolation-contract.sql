-- Latest-schema RLS, FK, sequence, immutable outlet and least-privilege checks.
-- Assert catalog-level RLS and role boundary in addition to data behavior.
DO $contract$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relname=ANY(ARRAY['outlets','accounts','outlet_settings','opening_hours','categories','menu_items','menu_options','dining_tables','payment_methods','daily_sequences','orders','order_lines','audit_events','catalog_usage','photo_cleanup','subscriptions'])
       AND c.relrowsecurity AND c.relforcerowsecurity) <> 16 THEN
  RAISE EXCEPTION 'Order tenant tables must enforce FORCE RLS';
 END IF;
 IF pg_has_role('order_tenant','order_migrator','MEMBER') OR pg_has_role('order_control','order_migrator','MEMBER') THEN
  RAISE EXCEPTION 'Runtime can assume migration role';
 END IF;
END
$contract$;
-- Exercise the new customer-facing subscription projection under the actual tenant role.
INSERT INTO accounts(id,username,password_hash,role,must_change_password)
 VALUES ('20000000-0000-4000-8000-000000000004','contract-platform-admin','fixture','ADMIN',false);
INSERT INTO plans(id,name,duration_days,price)
 VALUES ('80000000-0000-4000-8000-000000000001','Isolation fixture',30,69000);
INSERT INTO subscriptions(tenant_id,plan_id,plan_name,duration_days,price,starts_at,ends_at,admin_id)
 SELECT id,'80000000-0000-4000-8000-000000000001','Isolation fixture',30,69000,
 now(),now()+interval '30 days','20000000-0000-4000-8000-000000000004'
 FROM outlets WHERE id IN ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);

DO $$
BEGIN
 IF (SELECT count(*) FROM outlets)<>1 OR (SELECT count(*) FROM categories)<>1 OR (SELECT count(*) FROM orders)<>1 THEN
  RAISE EXCEPTION 'Tenant isolation failed';
 END IF;
 IF (SELECT count(tenant_id) FROM subscriptions)<>1 OR NOT EXISTS(
  SELECT tenant_id,plan_name,duration_days,starts_at,ends_at FROM subscriptions
  WHERE tenant_id='10000000-0000-4000-8000-000000000001' AND plan_name='Isolation fixture'
 ) THEN RAISE EXCEPTION 'Subscription snapshot isolation failed'; END IF;
 BEGIN
  PERFORM price FROM subscriptions;
  RAISE EXCEPTION 'Tenant can read restricted subscription payment fields';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  UPDATE subscriptions SET ends_at=now()+interval '60 days';
  RAISE EXCEPTION 'Tenant can extend own subscription';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM orders WHERE tenant_id='10000000-0000-4000-8000-000000000002') THEN
  RAISE EXCEPTION 'Cross-tenant read accepted';
 END IF;
 UPDATE categories SET name='Denied' WHERE tenant_id='10000000-0000-4000-8000-000000000002';
 IF FOUND THEN RAISE EXCEPTION 'Cross-tenant update accepted'; END IF;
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
 IF EXISTS(SELECT 1 FROM orders) OR EXISTS(SELECT 1 FROM categories) OR EXISTS(SELECT tenant_id FROM subscriptions) THEN RAISE EXCEPTION 'Unscoped data leaked'; END IF;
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
