-- This fixture is committed deliberately: the runner opens independent psql
-- sessions against the same disposable database to exercise real locking.
BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end)
VALUES ('10000000-0000-4000-8000-000000000009','concurrency-outlet','Concurrency',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009','race-cashier-a','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000009','race-cashier-b','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000009','race-owner','fixture','OWNER',false);
INSERT INTO categories(id,tenant_id,name)
VALUES ('30000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009','Minuman');
INSERT INTO menu_items(id,tenant_id,category_id,name,price)
VALUES ('40000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009','30000000-0000-4000-8000-000000000009','Kopi',20000);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES ('60000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009',current_date,1,'CASHIER',repeat('f',64),'70000000-0000-4000-8000-000000000009',now()+interval '30 min',20000,0,0,20000,0,0,'SUBTOTAL');
INSERT INTO order_lines(tenant_id,order_id,menu_id,menu_name,quantity,unit_price,line_total)
VALUES ('10000000-0000-4000-8000-000000000009','60000000-0000-4000-8000-000000000009','40000000-0000-4000-8000-000000000009','Kopi',1,20000,20000);
COMMIT;
