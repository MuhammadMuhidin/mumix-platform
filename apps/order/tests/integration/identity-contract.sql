-- Current-schema identity contract. Fixtures are created as the test database
-- administrator; assertions run as the actual restricted application roles.
BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES
 ('10000000-0000-4000-8000-000000000011','identity-active','Active',now()+interval '1 day'),
 ('10000000-0000-4000-8000-000000000012','identity-expired','Expired',now()-interval '1 day'),
 ('10000000-0000-4000-8000-000000000013','identity-disabled','Disabled',now()+interval '1 day');
UPDATE outlets SET enabled=false WHERE slug='identity-disabled';
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000011','identity-owner','fixture','OWNER',true),
 ('20000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000012','identity-expired-owner','fixture','OWNER',false),
 ('20000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000012','identity-expired-cashier','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000014','10000000-0000-4000-8000-000000000011','identity-cashier','fixture','CASHIER',false),
 ('20000000-0000-4000-8000-000000000015','10000000-0000-4000-8000-000000000013','identity-disabled-owner','fixture','OWNER',false);
INSERT INTO sessions(token_hash,account_id,expires_at) VALUES
 (repeat('1',64),'20000000-0000-4000-8000-000000000011',now()+interval '1 hour'),
 (repeat('2',64),'20000000-0000-4000-8000-000000000012',now()+interval '1 hour'),
 (repeat('3',64),'20000000-0000-4000-8000-000000000013',now()+interval '1 hour'),
 (repeat('4',64),'20000000-0000-4000-8000-000000000011',now()-interval '1 hour'),
 (repeat('5',64),'20000000-0000-4000-8000-000000000014',now()+interval '1 hour'),
 (repeat('6',64),'20000000-0000-4000-8000-000000000015',now()+interval '1 hour');

DO $$
DECLARE deadline timestamptz;
BEGIN
 SELECT temporary_password_expires_at INTO STRICT deadline FROM accounts WHERE username='identity-owner';
 IF deadline IS NULL OR deadline NOT BETWEEN now()+interval '23 hours' AND clock_timestamp()+interval '24 hours' THEN
  RAISE EXCEPTION 'Temporary credential must expire after 24 hours';
 END IF;
 IF EXISTS(SELECT 1 FROM accounts WHERE NOT must_change_password AND temporary_password_expires_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Permanent password has temporary deadline';
 END IF;
END $$;

SET LOCAL ROLE order_tenant;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('1',64)) WHERE role='OWNER' AND entitled AND must_change_password) THEN
  RAISE EXCEPTION 'First login requires password change';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('2',64)) WHERE role='OWNER' AND NOT entitled) THEN
  RAISE EXCEPTION 'Expired owner must retain read-only identity';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('5',64)) WHERE role='CASHIER' AND entitled AND NOT must_change_password) THEN
  RAISE EXCEPTION 'Active cashier rejected';
 END IF;
 IF EXISTS(SELECT 1 FROM principal(repeat('3',64))) OR EXISTS(SELECT 1 FROM principal(repeat('4',64)))
    OR EXISTS(SELECT 1 FROM principal(repeat('6',64))) OR EXISTS(SELECT 1 FROM principal(repeat('7',64))) THEN
  RAISE EXCEPTION 'Expired, disabled or unknown identity accepted';
 END IF;
 IF EXISTS(SELECT 1 FROM outlets) THEN RAISE EXCEPTION 'Unscoped tenant sees outlets'; END IF;
 BEGIN
  PERFORM password_hash FROM accounts;
  RAISE EXCEPTION 'Tenant role can read credential hashes';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000011',true);
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM outlet_settings WHERE expiry_minutes=30 AND tax_bps=0 AND service_bps=0) THEN
  RAISE EXCEPTION 'New outlet configuration missing';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM payment_methods WHERE name='Tunai' AND kind='CASH' AND active) THEN
  RAISE EXCEPTION 'Default cash payment method missing';
 END IF;
 IF EXISTS(SELECT 1 FROM outlets WHERE slug='identity-expired') THEN RAISE EXCEPTION 'Cross-tenant outlet visible'; END IF;
END $$;
RESET ROLE;
UPDATE accounts SET temporary_password_expires_at=now()-interval '1 second' WHERE username='identity-owner';
SET LOCAL ROLE order_tenant;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM principal(repeat('1',64))) THEN RAISE EXCEPTION 'Expired temporary password accepted'; END IF;
END $$;
RESET ROLE;
-- A reset must issue a new deadline; completing the password change clears it.
UPDATE accounts SET password_hash='new-fixture' WHERE username='identity-owner';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE username='identity-owner' AND temporary_password_expires_at>now()+interval '23 hours') THEN
  RAISE EXCEPTION 'Password reset did not renew deadline';
 END IF;
END $$;
UPDATE accounts SET must_change_password=false,password_hash='permanent-fixture' WHERE username='identity-owner';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM accounts WHERE username='identity-owner' AND temporary_password_expires_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Password change did not clear deadline';
 END IF;
END $$;
UPDATE accounts SET password_setup_pending=true WHERE username='identity-owner';
SET LOCAL ROLE order_tenant;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM principal(repeat('1',64))) THEN RAISE EXCEPTION 'Pending email setup accepted a session'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE order_control;
UPDATE accounts SET username='identity-new@example.test',password_hash='changed-fixture',password_setup_pending=true,
 must_change_password=false,temporary_password_expires_at=NULL
 WHERE id='20000000-0000-4000-8000-000000000011' AND role='OWNER';
DELETE FROM sessions WHERE account_id='20000000-0000-4000-8000-000000000011';
INSERT INTO customer_email_change_notices(id,account_id,payload)
 VALUES(gen_random_uuid(),'20000000-0000-4000-8000-000000000011','synthetic-encrypted-envelope');
DO $email_change$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM accounts WHERE id='20000000-0000-4000-8000-000000000011'
  AND tenant_id='10000000-0000-4000-8000-000000000011' AND username='identity-new@example.test' AND password_setup_pending) THEN
  RAISE EXCEPTION 'Email change did not preserve account and tenant';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM outlets WHERE id='10000000-0000-4000-8000-000000000011' AND subscription_end>now()) THEN
  RAISE EXCEPTION 'Email change affected subscription';
 END IF;
 IF EXISTS(SELECT 1 FROM sessions WHERE account_id='20000000-0000-4000-8000-000000000011') THEN
  RAISE EXCEPTION 'Old session not removed';
 END IF;
END $email_change$;
ROLLBACK;
