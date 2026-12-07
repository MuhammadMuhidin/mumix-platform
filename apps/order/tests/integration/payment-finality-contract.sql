-- Actual latest checkout API; a collection is identified by its server-issued key.
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);

DO $$
DECLARE
 t uuid:='10000000-0000-4000-8000-000000000001';
 o uuid:='60000000-0000-4000-8000-000000000001';
 a uuid:='20000000-0000-4000-8000-000000000002';
 b uuid:='20000000-0000-4000-8000-000000000003';
 m uuid;
 k uuid;
BEGIN
 SELECT id INTO STRICT m FROM payment_methods WHERE kind='CASH' AND tenant_id=t;
 IF NOT reserve_checkout(t,o,a,repeat('b',64)) THEN RAISE EXCEPTION 'Reservation failed'; END IF;
 IF reserve_checkout(t,o,b,repeat('c',64)) THEN RAISE EXCEPTION 'Competing cashier acquired lease'; END IF;
 IF confirm_checkout(t,o,a,repeat('b',64),gen_random_uuid(),m,50000) THEN RAISE EXCEPTION 'Confirmed before collection'; END IF;
 IF NOT start_payment(t,o,a,repeat('b',64),1,m) THEN RAISE EXCEPTION 'Start collection failed'; END IF;
 SELECT collection_key INTO STRICT k FROM orders WHERE id=o;
 IF k IS NULL THEN RAISE EXCEPTION 'Collection key not issued'; END IF;
 IF release_checkout(t,o,a,repeat('b',64)) OR cancel_pending(t,o,a,'Denied') THEN RAISE EXCEPTION 'Active collection abandoned'; END IF;
 BEGIN
  UPDATE order_lines SET quantity=2,line_total=40000 WHERE order_id=o;
  RAISE EXCEPTION 'Collection line changed';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Collection in progress' THEN RAISE; END IF;
 END;
 BEGIN
  UPDATE orders SET status='PAID' WHERE id=o;
  RAISE EXCEPTION 'Direct status mutation accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF confirm_checkout(t,o,b,repeat('c',64),k,m,50000) THEN RAISE EXCEPTION 'Other cashier confirmed'; END IF;
 IF NOT confirm_checkout(t,o,a,repeat('b',64),k,m,50000) THEN RAISE EXCEPTION 'Confirmation failed'; END IF;
 IF NOT confirm_checkout(t,o,a,repeat('b',64),k,m,50000) THEN RAISE EXCEPTION 'Exact retry rejected'; END IF;
 IF confirm_checkout(t,o,a,repeat('b',64),k,m,60000) THEN RAISE EXCEPTION 'Changed retry accepted'; END IF;
 IF (SELECT count(*) FROM audit_events WHERE order_id=o AND action='PAYMENT_CONFIRMED')<>1 THEN RAISE EXCEPTION 'Duplicate audit'; END IF;
 IF NOT EXISTS(SELECT 1 FROM orders WHERE id=o AND status='PAID' AND change_amount=30000 AND confirmation_key=k) THEN RAISE EXCEPTION 'Incorrect payment snapshot'; END IF;
 BEGIN
  UPDATE orders SET total=30000 WHERE id=o;
  RAISE EXCEPTION 'Paid order changed';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Terminal order is immutable' THEN RAISE; END IF;
 END;
 BEGIN
  UPDATE order_lines SET menu_name='Changed' WHERE order_id=o;
  RAISE EXCEPTION 'Paid line changed';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Order lines require pending order' THEN RAISE; END IF;
 END;
 IF cancel_pending(t,o,a,'Denied') THEN RAISE EXCEPTION 'Paid order cancelled'; END IF;
END $$;
UPDATE menu_items SET price=25000 WHERE id='40000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF (SELECT unit_price FROM order_lines WHERE order_id='60000000-0000-4000-8000-000000000001')<>20000 THEN RAISE EXCEPTION 'Historical price changed'; END IF;
END $$;
ROLLBACK;
