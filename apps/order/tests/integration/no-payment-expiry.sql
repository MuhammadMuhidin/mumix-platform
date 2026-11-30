BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES('10000000-0000-4000-8000-000000000001','expiry-recovery','Fixture',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','expiry-owner','fixture','OWNER',false),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','expiry-cashier','fixture','CASHIER',false);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date,1,'CASHIER',repeat('c',64),'70000000-0000-4000-8000-000000000001',now()+interval '30 min',10000,0,0,10000,0,0,'SUBTOTAL');
UPDATE orders SET lock_owner='20000000-0000-4000-8000-000000000002',lock_token_hash=repeat('b',64),lock_expires_at=clock_timestamp()-interval '1 second',payment_started_at=clock_timestamp()-interval '2 minutes',collection_method_id=(SELECT id FROM payment_methods WHERE tenant_id='10000000-0000-4000-8000-000000000001' AND kind='CASH');
UPDATE outlets SET subscription_end=clock_timestamp()-interval '1 second' WHERE id='10000000-0000-4000-8000-000000000001';
UPDATE outlets SET subscription_end=clock_timestamp()+interval '1 day' WHERE id='10000000-0000-4000-8000-000000000001';
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE t uuid:='10000000-0000-4000-8000-000000000001'; o uuid:='60000000-0000-4000-8000-000000000001'; a uuid:='20000000-0000-4000-8000-000000000001';
BEGIN
 IF NOT reconcile_no_payment(t,o,a,'Verified no funds') THEN RAISE EXCEPTION 'No-funds recovery failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM orders WHERE id=o AND status='EXPIRED' AND lock_owner IS NULL) THEN RAISE EXCEPTION 'Expired subscription revived pending order'; END IF;
 IF reserve_checkout(t,o,a,repeat('a',64)) THEN RAISE EXCEPTION 'Expired order accepted payment'; END IF;
END $$;
ROLLBACK;
