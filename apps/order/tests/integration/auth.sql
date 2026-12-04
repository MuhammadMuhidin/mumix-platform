BEGIN;
INSERT INTO outlets(id,slug,name,subscription_end) VALUES
 ('10000000-0000-4000-8000-000000000001','auth-fixture','Active',now()+interval '1 day'),
 ('10000000-0000-4000-8000-000000000002','expired-fixture','Expired',now()-interval '1 day');
INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','owner-a','fixture','OWNER',true),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','owner-b','fixture','OWNER',false),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002','cashier-b','fixture','CASHIER',false);
INSERT INTO sessions(token_hash,account_id,expires_at) VALUES
 (repeat('a',64),'20000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 (repeat('b',64),'20000000-0000-4000-8000-000000000002',now()+interval '1 hour'),
 (repeat('c',64),'20000000-0000-4000-8000-000000000003',now()+interval '1 hour'),
 (repeat('d',64),'20000000-0000-4000-8000-000000000001',now()-interval '1 hour');
SET LOCAL ROLE order_tenant;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('a',64)) WHERE role='OWNER' AND entitled AND must_change_password) THEN RAISE EXCEPTION 'First login policy missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('b',64)) WHERE role='OWNER' AND NOT entitled) THEN RAISE EXCEPTION 'Expired owner read-only denied'; END IF;
 IF EXISTS(SELECT 1 FROM principal(repeat('c',64))) OR EXISTS(SELECT 1 FROM principal(repeat('d',64))) THEN RAISE EXCEPTION 'Expired session or cashier accepted'; END IF;
 IF EXISTS(SELECT 1 FROM outlets) THEN RAISE EXCEPTION 'Missing tenant context leaks outlet'; END IF;
 BEGIN PERFORM password_hash FROM accounts; RAISE EXCEPTION 'Tenant role can read password hashes';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM outlet_settings WHERE expiry_minutes=30 AND tax_bps=0 AND service_bps=0) THEN RAISE EXCEPTION 'Outlet defaults missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM payment_methods WHERE name='Tunai' AND kind='CASH' AND active) THEN RAISE EXCEPTION 'Default payment method missing'; END IF;
END $$;
RESET ROLE;
UPDATE accounts SET temporary_password_expires_at=now()-interval '1 second' WHERE username='owner-a';
SET LOCAL ROLE order_tenant;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM principal(repeat('a',64))) THEN RAISE EXCEPTION 'Expired temporary password accepted'; END IF;
END $$;
RESET ROLE;

-- Verify the database guard with a disposable admin inside this rolled-back fixture.
INSERT INTO accounts(id,username,password_hash,role,must_change_password)
VALUES('20000000-0000-4000-8000-000000000004','totp-fixture','fixture','ADMIN',false);
INSERT INTO sessions(token_hash,account_id,expires_at)
VALUES(repeat('e',64),'20000000-0000-4000-8000-000000000004',now()+interval '1 hour');
INSERT INTO admin_totp(account_id,active_secret,last_counter) VALUES('20000000-0000-4000-8000-000000000004','encrypted-fixture',0);
SET LOCAL ROLE order_control;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM principal(repeat('e',64))) THEN RAISE EXCEPTION 'Unverified session accepted'; END IF;
 BEGIN
  INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(repeat('f',64),'20000000-0000-4000-8000-000000000004',now()+interval '1 hour');
  RAISE EXCEPTION 'Unverified session insert accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $test$;
INSERT INTO sessions(token_hash,account_id,expires_at,totp_verified) VALUES(repeat('f',64),'20000000-0000-4000-8000-000000000004',now()+interval '1 hour',true);
DO $test$ BEGIN IF NOT EXISTS(SELECT 1 FROM principal(repeat('f',64)) WHERE role='ADMIN') THEN RAISE EXCEPTION 'Verified admin rejected'; END IF; END $test$;
DO $test$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM lock_order_session(repeat('f',64),'20000000-0000-4000-8000-000000000004') WHERE totp_verified) THEN
  RAISE EXCEPTION 'Verified session could not be locked by runtime role';
 END IF;
 IF EXISTS(SELECT 1 FROM lock_order_session(repeat('d',64),'20000000-0000-4000-8000-000000000001'))
    OR EXISTS(SELECT 1 FROM lock_order_session(repeat('f',64),'20000000-0000-4000-8000-000000000001')) THEN
  RAISE EXCEPTION 'Expired or mismatched session accepted';
 END IF;
 IF has_column_privilege(current_user,'sessions','totp_verified','UPDATE') THEN
  RAISE EXCEPTION 'Runtime role can update TOTP verification state';
 END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE order_tenant;
DO $test$ BEGIN
 IF has_function_privilege(current_user,'lock_order_session(text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Tenant role can lock control sessions'; END IF;
 BEGIN PERFORM active_secret FROM admin_totp; RAISE EXCEPTION 'Tenant role can read TOTP secrets'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM token_hash FROM admin_totp_challenges; RAISE EXCEPTION 'Tenant role can read challenges'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
ROLLBACK;
