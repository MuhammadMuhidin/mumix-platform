-- Continue with the winner of the two concurrent reservations.
BEGIN;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000009',true);
SET LOCAL ROLE order_tenant;
DO $$
DECLARE
 o orders%ROWTYPE;
 m uuid;
BEGIN
 SELECT * INTO STRICT o FROM orders WHERE tenant_id=tenant_scope();
 SELECT id INTO STRICT m FROM payment_methods WHERE tenant_id=o.tenant_id AND kind='CASH';
 IF reserve_checkout(o.tenant_id,o.id,o.lock_owner,repeat('d',64)) THEN
  RAISE EXCEPTION 'Second session acquired the active lease';
 END IF;
 IF NOT start_payment(o.tenant_id,o.id,o.lock_owner,o.lock_token_hash,o.version,m) THEN
  RAISE EXCEPTION 'First collection failed';
 END IF;
END $$;
RESET ROLE;
UPDATE orders SET lock_expires_at=clock_timestamp()-interval '1 second' WHERE tenant_id=tenant_scope();
SET LOCAL ROLE order_tenant;
DO $$
DECLARE
 first_attempt orders%ROWTYPE;
 owner_id uuid;
 new_key uuid;
BEGIN
 SELECT * INTO STRICT first_attempt FROM orders WHERE tenant_id=tenant_scope();
 SELECT id INTO STRICT owner_id FROM accounts WHERE tenant_id=tenant_scope() AND role='OWNER';
 IF NOT reconcile_no_payment(tenant_scope(),first_attempt.id,owner_id,first_attempt.collection_key,'No money received') THEN
  RAISE EXCEPTION 'Verified release failed';
 END IF;
 IF NOT reserve_checkout(tenant_scope(),first_attempt.id,first_attempt.lock_owner,first_attempt.lock_token_hash)
  OR start_payment(tenant_scope(),first_attempt.id,first_attempt.lock_owner,first_attempt.lock_token_hash,first_attempt.version-1,first_attempt.collection_method_id)
  OR NOT start_payment(tenant_scope(),first_attempt.id,first_attempt.lock_owner,first_attempt.lock_token_hash,first_attempt.version,first_attempt.collection_method_id) THEN
  RAISE EXCEPTION 'Reopened checkout did not enforce version';
 END IF;
 SELECT collection_key INTO STRICT new_key FROM orders WHERE id=first_attempt.id;
 IF new_key IS NULL OR new_key=first_attempt.collection_key THEN RAISE EXCEPTION 'Reused collection identity'; END IF;
 BEGIN
  PERFORM confirm_checkout(tenant_scope(),first_attempt.id,first_attempt.lock_owner,first_attempt.lock_token_hash,first_attempt.collection_key,first_attempt.collection_method_id,20000);
  RAISE EXCEPTION 'Stale confirmation accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 IF reconcile_no_payment(tenant_scope(),first_attempt.id,owner_id,first_attempt.collection_key,'Old form') THEN
  RAISE EXCEPTION 'Stale recovery accepted';
 END IF;
END $$;
COMMIT;
