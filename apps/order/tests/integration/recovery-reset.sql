BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES('10000000-0000-4000-8000-000000000001','recovery-fixture','Recovery',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','recovery-owner','fixture','OWNER',false),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','recovery-cashier','fixture','CASHIER',false);
INSERT INTO categories(id,tenant_id,name) VALUES('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Food');
INSERT INTO menu_items(id,tenant_id,category_id,name,price) VALUES('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Nasi',20000);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date,1,'CASHIER',repeat('a',64),'70000000-0000-4000-8000-000000000001',now()+interval '30 min',20000,0,0,20000,0,0,'SUBTOTAL');
INSERT INTO order_lines(tenant_id,order_id,menu_id,menu_name,quantity,unit_price,line_total) VALUES('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Nasi',1,20000,20000);
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE t uuid:='10000000-0000-4000-8000-000000000001'; a uuid:='20000000-0000-4000-8000-000000000002'; o uuid:='60000000-0000-4000-8000-000000000001'; m uuid;
BEGIN
 SELECT id INTO m FROM payment_methods WHERE tenant_id=t AND kind='CASH';
 IF NOT reserve_checkout(t,o,a,repeat('b',64)) OR NOT start_payment(t,o,a,repeat('b',64),1,m) THEN RAISE EXCEPTION 'Collection setup failed'; END IF;
 IF reconcile_received_payment(t,o,'20000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',20000,'Verified funds') THEN RAISE EXCEPTION 'Recovery accepted during lease'; END IF;
END $$;
RESET ROLE;
UPDATE accounts SET active=false,must_change_password=true WHERE id='20000000-0000-4000-8000-000000000002';
DO $$ BEGIN
 BEGIN UPDATE payment_methods SET name='Changed' WHERE tenant_id='10000000-0000-4000-8000-000000000001'; RAISE EXCEPTION 'Method changed during collection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Collection in progress' THEN RAISE; END IF; END;
END $$;
UPDATE orders SET lock_expires_at=clock_timestamp()-interval '1 second' WHERE id='60000000-0000-4000-8000-000000000001';
UPDATE outlets SET subscription_end=clock_timestamp()-interval '1 second' WHERE id='10000000-0000-4000-8000-000000000001';
SET LOCAL ROLE order_tenant;
DO $$
DECLARE t uuid:='10000000-0000-4000-8000-000000000001'; a uuid:='20000000-0000-4000-8000-000000000001'; o uuid:='60000000-0000-4000-8000-000000000001'; k uuid:='80000000-0000-4000-8000-000000000001';
BEGIN
 IF NOT reconcile_received_payment(t,o,a,k,20000,'Verified funds') OR NOT reconcile_received_payment(t,o,a,k,20000,'Verified funds') THEN RAISE EXCEPTION 'Recovery failed'; END IF;
 IF (SELECT count(*) FROM audit_events WHERE action='COLLECTION_RECONCILED')<>1 THEN RAISE EXCEPTION 'Duplicate recovery audit'; END IF;
 IF NOT EXISTS(SELECT 1 FROM orders WHERE id=o AND status='PAID' AND paid_by='20000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Original cashier lost'; END IF;
END $$;
ROLLBACK;
