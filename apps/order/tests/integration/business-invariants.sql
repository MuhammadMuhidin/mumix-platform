BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES
 ('10000000-0000-4000-8000-000000000001','business-fixture','Business',now()+interval '1 day'),
 ('10000000-0000-4000-8000-000000000002','business-other','Other',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','business-owner','fixture','OWNER',false),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','business-cashier','fixture','CASHIER',false);
INSERT INTO sessions(token_hash,account_id,expires_at) VALUES
 (repeat('a',64),'20000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 (repeat('b',64),'20000000-0000-4000-8000-000000000002',now()+interval '1 hour');
INSERT INTO categories(id,tenant_id,name) VALUES
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Food'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other');
INSERT INTO menu_items(id,tenant_id,category_id,name,price) VALUES
 ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Used',10000),
 ('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Unused',20000);
INSERT INTO menu_options(id,tenant_id,menu_id,kind,name,price) VALUES
 ('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','ADDITION','Extra',0);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date,1,'CASHIER',repeat('c',64),'70000000-0000-4000-8000-000000000001',now()+interval '30 min',10000,0,0,10000,0,0,'SUBTOTAL');
INSERT INTO order_lines(tenant_id,order_id,menu_id,menu_name,quantity,unit_price,line_total,option_ids) VALUES
 ('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Used',1,10000,10000,ARRAY['50000000-0000-4000-8000-000000000001'::uuid]);
DELETE FROM order_lines WHERE order_id='60000000-0000-4000-8000-000000000001';
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);
DO $$
BEGIN
 BEGIN
  PERFORM remove_catalog_entry(repeat('b',64),'menu','40000000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'Cashier deletion allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM remove_catalog_entry(repeat('a',64),'category','30000000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'Cross-tenant deletion allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Catalog entry not found' THEN RAISE; END IF; END;
 PERFORM remove_catalog_entry(repeat('a',64),'menu','40000000-0000-4000-8000-000000000002');
 IF EXISTS(SELECT 1 FROM menu_items WHERE id='40000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Unused menu not deleted'; END IF;
 PERFORM remove_catalog_entry(repeat('a',64),'option','50000000-0000-4000-8000-000000000001');
 PERFORM remove_catalog_entry(repeat('a',64),'menu','40000000-0000-4000-8000-000000000001');
 IF NOT EXISTS(SELECT 1 FROM menu_items WHERE id='40000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL AND NOT active) THEN RAISE EXCEPTION 'Historical menu lost'; END IF;
 IF NOT EXISTS(SELECT 1 FROM menu_options WHERE id='50000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Historical option lost'; END IF;
 PERFORM remove_catalog_entry(repeat('a',64),'category','30000000-0000-4000-8000-000000000001');
 IF NOT EXISTS(SELECT 1 FROM categories WHERE id='30000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Historical category lost'; END IF;
 BEGIN DELETE FROM menu_items; RAISE EXCEPTION 'Direct deletion allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
