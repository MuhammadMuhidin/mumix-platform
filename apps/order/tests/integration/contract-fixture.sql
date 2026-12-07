-- Shared synthetic fixture; each contract below runs in its own transaction.
BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES
 ('10000000-0000-4000-8000-000000000001','contract-outlet-a','Outlet A',now()+interval '1 day'),
 ('10000000-0000-4000-8000-000000000002','contract-outlet-b','Outlet B',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','contract-owner','fixture','OWNER',false),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','contract-cashier','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','contract-other-cashier','fixture','CASHIER',false);
INSERT INTO sessions(token_hash,account_id,expires_at) VALUES
 (repeat('a',64),'20000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 (repeat('b',64),'20000000-0000-4000-8000-000000000002',now()+interval '1 hour');
INSERT INTO categories(id,tenant_id,name) VALUES
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Makanan'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Makanan');
INSERT INTO menu_items(id,tenant_id,category_id,name,price) VALUES
 ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Nasi',20000),
 ('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Unused',10000);
INSERT INTO menu_options(id,tenant_id,menu_id,kind,name,price) VALUES
 ('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','ADDITION','Extra',0);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES ('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date,1,'CASHIER',repeat('c',64),'70000000-0000-4000-8000-000000000001',now()+interval '30 min',20000,0,0,20000,0,0,'SUBTOTAL');
INSERT INTO order_lines(tenant_id,order_id,menu_id,menu_name,quantity,unit_price,line_total,option_ids)
VALUES ('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Nasi',1,20000,20000,ARRAY['50000000-0000-4000-8000-000000000001'::uuid]);
