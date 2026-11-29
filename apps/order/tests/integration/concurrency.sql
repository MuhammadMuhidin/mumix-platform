INSERT INTO outlets(id,slug,name,subscription_end) VALUES('10000000-0000-4000-8000-000000000009','race-fixture','Race',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009','race-cashier-1','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000009','race-cashier-2','fixture','CASHIER',false);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES('60000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009',current_date,1,'CASHIER',repeat('f',64),'70000000-0000-4000-8000-000000000009',now()+interval '30 min',20000,0,0,20000,0,0,'SUBTOTAL');
