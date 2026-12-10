-- Current schema privileges, ownership and bounded security-state cleanup.
BEGIN;
DO $$
DECLARE recovery_table text;
BEGIN
 IF has_table_privilege('order_control','orders','SELECT')
 OR has_table_privilege('order_control','order_lines','SELECT')
 OR has_column_privilege('order_tenant','accounts','password_hash','SELECT')
 OR has_column_privilege('order_tenant','orders','status','UPDATE')
 OR has_function_privilege('order_tenant','prune_order_security_state()','EXECUTE')
 OR has_function_privilege('order_tenant','begin_collection(uuid,uuid,uuid,text,integer)','EXECUTE')
 OR has_function_privilege('order_tenant','reconcile_no_payment(uuid,uuid,uuid,text)','EXECUTE') THEN
  RAISE EXCEPTION 'Excessive runtime privileges';
 END IF;
 IF NOT has_function_privilege('order_control','prune_order_security_state()','EXECUTE')
 OR NOT has_function_privilege('order_tenant','start_payment(uuid,uuid,uuid,text,integer,uuid)','EXECUTE')
 OR NOT has_function_privilege('order_tenant','reconcile_no_payment(uuid,uuid,uuid,uuid,text)','EXECUTE') THEN
  RAISE EXCEPTION 'Current runtime grants missing';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner
  WHERE n.nspname='public' AND c.relname IN ('orders','accounts','order_lines','catalog_usage','photo_cleanup') AND r.rolname<>'order_migrator') THEN
  RAISE EXCEPTION 'Incorrect migration object owner';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('order_control','order_tenant','order_migrator') AND (rolsuper OR rolbypassrls)) THEN
  RAISE EXCEPTION 'Privileged application role';
 END IF;
 FOREACH recovery_table IN ARRAY ARRAY['customer_password_tokens','customer_password_outbox','customer_password_rate_limits','customer_email_change_notices'] LOOP
  IF has_table_privilege('order_tenant',recovery_table,'SELECT,INSERT,UPDATE,DELETE')
     OR NOT has_table_privilege('order_control',recovery_table,'SELECT')
     OR NOT has_table_privilege('order_control',recovery_table,'INSERT')
     OR NOT has_table_privilege('order_control',recovery_table,'UPDATE')
     OR NOT has_table_privilege('order_control',recovery_table,'DELETE')
     OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=recovery_table::regclass AND relrowsecurity AND relforcerowsecurity) THEN
   RAISE EXCEPTION 'Incorrect recovery table privileges for %', recovery_table;
  END IF;
 END LOOP;
END $$;
INSERT INTO rate_windows VALUES(repeat('a',64),now()-interval '2 hours',1),(repeat('b',64),now()+interval '1 hour',1);
SET LOCAL ROLE order_control;
SELECT prune_order_security_state();
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM rate_windows WHERE key=repeat('a',64)) OR NOT EXISTS(SELECT 1 FROM rate_windows WHERE key=repeat('b',64)) THEN
  RAISE EXCEPTION 'Cleanup removed active or retained expired rate window';
 END IF;
END $$;
ROLLBACK;
