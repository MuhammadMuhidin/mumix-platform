BEGIN;
-- Synthetic IDs on a disposable database only. The entire fixture is rolled back.
INSERT INTO outlets(id,slug,name,subscription_end) VALUES
 ('10000000-0000-4000-8000-000000000001','fixture-a','Outlet A',now()+interval '1 day'),
 ('10000000-0000-4000-8000-000000000002','fixture-b','Outlet B',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','cashier-a','fixture-not-a-password-hash','CASHIER');
INSERT INTO categories(id,tenant_id,name) VALUES
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Food'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Food');
INSERT INTO menu_items(id,tenant_id,category_id,name,price) VALUES
 ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Nasi',20000);
INSERT INTO payment_methods(id,tenant_id,name,kind) VALUES
 ('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Tunai','CASH');
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE n bigint;
BEGIN
 IF (SELECT count(*) FROM outlets)<>1 OR (SELECT count(*) FROM categories)<>1 THEN RAISE EXCEPTION 'RLS read failed'; END IF;
 BEGIN
  INSERT INTO categories(tenant_id,name) VALUES('10000000-0000-4000-8000-000000000002','Denied');
  RAISE EXCEPTION 'RLS write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO menu_items(tenant_id,category_id,name,price) VALUES('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','Denied',100);
  RAISE EXCEPTION 'Cross-tenant reference allowed';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 n:=next_order_number('10000000-0000-4000-8000-000000000001','2026-11-30');
 IF n<>1 OR next_order_number('10000000-0000-4000-8000-000000000001','2026-11-30')<>2 OR next_order_number('10000000-0000-4000-8000-000000000001','2026-12-01')<>1 THEN RAISE EXCEPTION 'Sequence mismatch'; END IF;
END $$;
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','2026-11-30',1,'CASHIER',repeat('a',64),'70000000-0000-4000-8000-000000000001',now()+interval '30 min',20000,0,0,20000,0,0,'SUBTOTAL');
INSERT INTO order_lines(tenant_id,order_id,menu_id,menu_name,quantity,unit_price,line_total)
VALUES('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Nasi',1,20000,20000);
UPDATE orders SET status='PAID',paid_at=now(),paid_by='20000000-0000-4000-8000-000000000001',
 method_id='50000000-0000-4000-8000-000000000001',method_name='Tunai',method_kind='CASH',tendered=50000,change_amount=30000;
DO $$
BEGIN
 BEGIN
  UPDATE orders SET total=30000;
  RAISE EXCEPTION 'Paid mutation allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Terminal order is immutable' THEN RAISE; END IF; END;
 BEGIN
  UPDATE order_lines SET menu_name='Changed';
  RAISE EXCEPTION 'Paid line mutation allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Order lines require pending order' THEN RAISE; END IF; END;
END $$;
UPDATE menu_items SET price=25000;
DO $$ BEGIN
 IF (SELECT unit_price FROM order_lines)<>20000 THEN RAISE EXCEPTION 'Snapshot changed'; END IF;
END $$;
-- Check order and order-line visibility under a different valid tenant context.
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000002',true);
DO $tenant_isolation$ BEGIN
 IF EXISTS(SELECT 1 FROM orders WHERE id='60000000-0000-4000-8000-000000000001')
 OR EXISTS(SELECT 1 FROM order_lines WHERE order_id='60000000-0000-4000-8000-000000000001')
 THEN RAISE EXCEPTION 'Cross-tenant order data leaked'; END IF;
END $tenant_isolation$;
SELECT set_config('mumix.tenant_id','',true);
DO $$ BEGIN IF EXISTS(SELECT 1 FROM orders) THEN RAISE EXCEPTION 'Missing context leaks data'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE order_control;
DO $$ BEGIN
 BEGIN
  PERFORM * FROM orders;
  RAISE EXCEPTION 'Control role has operational access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE outlets SET slug='mutated' WHERE slug='fixture-a';
  RAISE EXCEPTION 'Slug mutation allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Outlet identity is immutable' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
