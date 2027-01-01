\set ON_ERROR_STOP on
BEGIN;

DO $test$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['signup_requests','signup_verifications','signup_trials','signup_settings','signup_limits','signup_outbox','signup_send_budget'] LOOP
  IF NOT has_table_privilege('cash_control',tbl,'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('cash_tenant',tbl,'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('cash_public',tbl,'SELECT,INSERT,UPDATE,DELETE') THEN
   RAISE EXCEPTION 'unexpected privileges on %',tbl;
  END IF;
  IF NOT EXISTS(SELECT FROM pg_class WHERE oid=tbl::regclass AND relrowsecurity AND relforcerowsecurity) THEN
   RAISE EXCEPTION 'RLS missing for %',tbl;
  END IF;
 END LOOP;
 IF NOT has_table_privilege('cash_control','signup_seen_emails','SELECT')
   OR has_table_privilege('cash_control','signup_seen_emails','INSERT,UPDATE,DELETE')
   OR has_table_privilege('cash_tenant','signup_seen_emails','SELECT,INSERT,UPDATE,DELETE')
   OR has_table_privilege('cash_public','signup_seen_emails','SELECT,INSERT,UPDATE,DELETE')
   OR NOT EXISTS(SELECT FROM pg_class WHERE oid='signup_seen_emails'::regclass AND relrowsecurity AND relforcerowsecurity) THEN
  RAISE EXCEPTION 'unexpected privileges on signup_seen_emails';
 END IF;
END
$test$;

SET ROLE cash_control;
INSERT INTO accounts(id,email,password_hash,role,email_verified_at)
 VALUES('00000000-0000-4000-8000-000000000101','signup-fixture@example.test','$argon2id$synthetic','CUSTOMER',clock_timestamp());
INSERT INTO tenants(id,owner_id)
 VALUES('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101');
INSERT INTO subscriptions(tenant_id,plan_id,plan_name,days,price,starts_at,ends_at)
 VALUES('00000000-0000-4000-8000-000000000102','cafe0000-0000-4000-8000-000000000030','Uji coba',30,0,
 now(),now()+interval '30 days');
INSERT INTO signup_trials(email_hash,tenant_id,started_at,ends_at)
 VALUES(repeat('b',64),'00000000-0000-4000-8000-000000000102',now(),now()+interval '30 days');
SET CONSTRAINTS ALL IMMEDIATE;
DO $test$
BEGIN
 IF effective_subscription('00000000-0000-4000-8000-000000000102') <> 'ACTIVE' THEN
  RAISE EXCEPTION 'trial must be active';
 END IF;
 IF NOT EXISTS(SELECT FROM notification_recipients WHERE tenant_id='00000000-0000-4000-8000-000000000102' AND subscription_state='active') THEN
  RAISE EXCEPTION 'trial must be visible to reminders';
 END IF;
 IF NOT EXISTS(SELECT FROM signup_seen_emails WHERE email_hash=encode(sha256(
  convert_to('signup-trial','UTF8')||decode('00','hex')||convert_to('cash','UTF8')||
  decode('00','hex')||convert_to('signup-fixture@example.test','UTF8')),'hex')) THEN
  RAISE EXCEPTION 'account email must be recorded';
 END IF;
END
$test$;
UPDATE subscriptions SET starts_at=clock_timestamp()-interval '31 days',ends_at=clock_timestamp()-interval '1 second'
 WHERE tenant_id='00000000-0000-4000-8000-000000000102';
DO $test$
BEGIN
 IF effective_subscription('00000000-0000-4000-8000-000000000102') <> 'EXPIRED' THEN
  RAISE EXCEPTION 'expired trial must not remain active';
 END IF;
END
$test$;
RESET ROLE;
SET ROLE cash_migrator;
DO $test$
BEGIN
 IF EXISTS(SELECT FROM signup_trials WHERE tenant_id='00000000-0000-4000-8000-000000000102') THEN
  RAISE EXCEPTION 'migrator must not bypass signup RLS';
 END IF;
END
$test$;
ROLLBACK;
