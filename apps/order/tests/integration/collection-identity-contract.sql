-- Start from the winning real concurrent checkout reservation. The tests use
-- the latest collection_key and version contracts, not the removed overload.
BEGIN;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000009',true);
SET LOCAL ROLE order_tenant;
DO $$
DECLARE reserved orders%ROWTYPE;
DECLARE collecting orders%ROWTYPE;
DECLARE method uuid;
BEGIN
 SELECT * INTO STRICT reserved FROM orders WHERE tenant_id=tenant_scope();
 SELECT id INTO STRICT method FROM payment_methods WHERE tenant_id=tenant_scope() AND kind='CASH';
 IF reserved.lock_owner IS NULL OR reserved.lock_token_hash IS NULL THEN RAISE EXCEPTION 'No concurrent winner'; END IF;
 IF reserve_checkout(reserved.tenant_id,reserved.id,reserved.lock_owner,repeat('d',64)) THEN
  RAISE EXCEPTION 'Second session of same cashier acquired active lease';
 END IF;
 IF NOT start_payment(reserved.tenant_id,reserved.id,reserved.lock_owner,reserved.lock_token_hash,reserved.version,method) THEN
  RAISE EXCEPTION 'Winning reservation could not begin collection';
 END IF;
 SELECT * INTO STRICT collecting FROM orders WHERE id=reserved.id;
 IF collecting.collection_key IS NULL OR collecting.version<>reserved.version+1 OR collecting.collection_method_id IS DISTINCT FROM method THEN
  RAISE EXCEPTION 'Collection key, method or version not bound';
 END IF;
 IF NOT start_payment(reserved.tenant_id,reserved.id,reserved.lock_owner,reserved.lock_token_hash,reserved.version,method) THEN
  RAISE EXCEPTION 'Same collection retry rejected';
 END IF;
 IF (SELECT collection_key FROM orders WHERE id=reserved.id) IS DISTINCT FROM collecting.collection_key THEN
  RAISE EXCEPTION 'Idempotent start changed collection identity';
 END IF;
END $$;
RESET ROLE;
-- Make the existing lease expire deterministically; no waiting on a real timer.
UPDATE orders SET lock_expires_at=clock_timestamp()-interval '1 second' WHERE tenant_id='10000000-0000-4000-8000-000000000009';
SET LOCAL ROLE order_tenant;
DO $$
DECLARE old_attempt orders%ROWTYPE;
DECLARE new_attempt orders%ROWTYPE;
DECLARE owner_id uuid;
BEGIN
 SELECT * INTO STRICT old_attempt FROM orders WHERE tenant_id=tenant_scope();
 SELECT id INTO STRICT owner_id FROM accounts WHERE tenant_id=tenant_scope() AND role='OWNER';
 IF NOT reconcile_no_payment(tenant_scope(),old_attempt.id,owner_id,old_attempt.collection_key,'Verified no payment') THEN
  RAISE EXCEPTION 'Verified release failed';
 END IF;
 IF NOT reserve_checkout(tenant_scope(),old_attempt.id,old_attempt.lock_owner,old_attempt.lock_token_hash) THEN
  RAISE EXCEPTION 'Released order could not reserve again';
 END IF;
 IF start_payment(tenant_scope(),old_attempt.id,old_attempt.lock_owner,old_attempt.lock_token_hash,old_attempt.version-1,old_attempt.collection_method_id) THEN
  RAISE EXCEPTION 'Stale checkout version accepted';
 END IF;
 IF NOT start_payment(tenant_scope(),old_attempt.id,old_attempt.lock_owner,old_attempt.lock_token_hash,old_attempt.version,old_attempt.collection_method_id) THEN
  RAISE EXCEPTION 'Current checkout version rejected';
 END IF;
 SELECT * INTO STRICT new_attempt FROM orders WHERE id=old_attempt.id;
 IF new_attempt.collection_key IS NULL OR new_attempt.collection_key=old_attempt.collection_key THEN
  RAISE EXCEPTION 'Collection identity reused after reconciliation';
 END IF;
 IF new_attempt.version<>old_attempt.version+1 THEN RAISE EXCEPTION 'New collection did not advance version'; END IF;
 BEGIN
  PERFORM confirm_checkout(tenant_scope(),old_attempt.id,old_attempt.lock_owner,old_attempt.lock_token_hash,old_attempt.collection_key,old_attempt.collection_method_id,20000);
  RAISE EXCEPTION 'Stale confirmation accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 IF reconcile_no_payment(tenant_scope(),old_attempt.id,owner_id,old_attempt.collection_key,'Stale form') THEN
  RAISE EXCEPTION 'Stale reconciliation accepted';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM orders WHERE id=new_attempt.id AND status='PENDING' AND collection_key=new_attempt.collection_key) THEN
  RAISE EXCEPTION 'Stale request changed active collection';
 END IF;
END $$;
COMMIT;
