-- Two independent concurrent confirmation requests have completed.
BEGIN;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000009',true);
SET LOCAL ROLE order_tenant;
DO $$
DECLARE
 paid orders%ROWTYPE;
 original_token text;
BEGIN
 SELECT * INTO STRICT paid FROM orders WHERE tenant_id=tenant_scope();
 IF paid.status<>'PAID' OR paid.total<>20000 OR paid.tendered<>20000 OR paid.change_amount<>0 OR paid.confirmation_key IS NULL THEN
  RAISE EXCEPTION 'Final payment snapshot incorrect';
 END IF;
 IF paid.payment_started_at IS NOT NULL OR paid.collection_key IS NOT NULL OR paid.lock_owner IS NOT NULL THEN
  RAISE EXCEPTION 'Final payment retained active collection';
 END IF;
 IF (SELECT count(*) FROM audit_events WHERE order_id=paid.id AND action='PAYMENT_CONFIRMED')<>1 THEN
  RAISE EXCEPTION 'Duplicate payment audit';
 END IF;
 IF (SELECT count(*) FROM audit_events WHERE order_id=paid.id AND action='COLLECTION_NOT_RECEIVED')<>1 THEN
  RAISE EXCEPTION 'Missing verified release audit';
 END IF;
 original_token:=CASE WHEN paid.paid_by='20000000-0000-4000-8000-000000000009' THEN repeat('b',64) ELSE repeat('c',64) END;
 IF NOT confirm_checkout(paid.tenant_id,paid.id,paid.paid_by,original_token,paid.confirmation_key,paid.method_id,20000) THEN
  RAISE EXCEPTION 'Exact retry no longer idempotent';
 END IF;
 IF confirm_checkout(paid.tenant_id,paid.id,paid.paid_by,original_token,paid.confirmation_key,paid.method_id,20001) THEN
  RAISE EXCEPTION 'Changed payment amount accepted after finalization';
 END IF;
END $$;
ROLLBACK;
