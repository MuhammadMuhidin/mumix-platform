BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES('10000000-0000-4000-8000-000000000001','checkout-fixture','Fixture',now()+interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','cashier-1','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','cashier-2','fixture','CASHIER',false);
INSERT INTO categories(id,tenant_id,name) VALUES('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Food');
INSERT INTO menu_items(id,tenant_id,category_id,name,price) VALUES('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Nasi',20000);
INSERT INTO payment_methods(id,tenant_id,name,kind) VALUES('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Tunai','CASH');
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);
INSERT INTO orders(id,tenant_id,business_date,number,source,public_token_hash,request_key,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
VALUES('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date,1,'CASHIER',repeat('a',64),'70000000-0000-4000-8000-000000000001',now()+interval '30 min',20000,0,0,20000,0,0,'SUBTOTAL');
INSERT INTO order_lines(tenant_id,order_id,menu_id,menu_name,quantity,unit_price,line_total)
VALUES('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Nasi',1,20000,20000);
DO $$
DECLARE t uuid:='10000000-0000-4000-8000-000000000001'; a uuid:='20000000-0000-4000-8000-000000000001'; b uuid:='20000000-0000-4000-8000-000000000002'; o uuid:='60000000-0000-4000-8000-000000000001'; m uuid:='50000000-0000-4000-8000-000000000001'; k uuid:='80000000-0000-4000-8000-000000000001';
BEGIN
 IF NOT reserve_checkout(t,o,a,repeat('b',64)) THEN RAISE EXCEPTION 'Could not acquire lock'; END IF;
 IF reserve_checkout(t,o,b,repeat('c',64)) THEN RAISE EXCEPTION 'Competing cashier acquired lock'; END IF;
 IF confirm_checkout(t,o,a,repeat('b',64),k,m,50000) THEN RAISE EXCEPTION 'Payment accepted before collection'; END IF;
 IF NOT begin_collection(t,o,a,repeat('b',64),1) THEN RAISE EXCEPTION 'Collection failed'; END IF;
 IF release_checkout(t,o,a,repeat('b',64)) OR cancel_pending(t,o,a,'test') THEN RAISE EXCEPTION 'Collection was abandoned'; END IF;
 BEGIN UPDATE order_lines SET quantity=2,line_total=40000; RAISE EXCEPTION 'Collection mutation allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Collection in progress' THEN RAISE; END IF; END;
 BEGIN UPDATE orders SET status='PAID'; RAISE EXCEPTION 'Direct payment allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF confirm_checkout(t,o,b,repeat('c',64),k,m,50000) THEN RAISE EXCEPTION 'Other cashier confirmed'; END IF;
 IF NOT confirm_checkout(t,o,a,repeat('b',64),k,m,50000) THEN RAISE EXCEPTION 'Confirmation failed'; END IF;
 IF NOT confirm_checkout(t,o,a,repeat('b',64),k,m,50000) THEN RAISE EXCEPTION 'Idempotent retry failed'; END IF;
 IF confirm_checkout(t,o,a,repeat('b',64),k,m,60000) THEN RAISE EXCEPTION 'Changed retry allowed'; END IF;
 IF (SELECT count(*) FROM audit_events WHERE action='PAYMENT_CONFIRMED')<>1 THEN RAISE EXCEPTION 'Duplicate audit'; END IF;
 IF NOT EXISTS(SELECT 1 FROM orders WHERE id=o AND status='PAID' AND change_amount=30000) THEN RAISE EXCEPTION 'Incorrect payment snapshot'; END IF;
END $$;
ROLLBACK;
