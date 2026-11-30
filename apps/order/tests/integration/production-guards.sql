BEGIN;
-- Assert privileges under the real migration owner, not a superuser.
DO $$
BEGIN
 IF has_table_privilege('order_control','orders','SELECT') OR has_table_privilege('order_control','order_lines','SELECT') OR has_column_privilege('order_tenant','accounts','password_hash','SELECT') OR has_column_privilege('order_tenant','orders','status','UPDATE') OR has_function_privilege('order_tenant','prune_order_security_state()','EXECUTE') THEN RAISE EXCEPTION 'Privilege regression'; END IF;
 IF NOT has_function_privilege('order_control','prune_order_security_state()','EXECUTE') THEN RAISE EXCEPTION 'Cleanup grant missing'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' AND c.relname IN ('orders','accounts','order_lines','catalog_usage') AND r.rolname<>'order_migrator') THEN RAISE EXCEPTION 'Migration owner mismatch'; END IF;
END $$;
INSERT INTO rate_windows VALUES(repeat('a',64),now()-interval '2 hours',1),(repeat('b',64),now()+interval '1 hour',1);
SET LOCAL ROLE order_control;
SELECT prune_order_security_state();
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM rate_windows WHERE key=repeat('a',64)) OR NOT EXISTS(SELECT 1 FROM rate_windows WHERE key=repeat('b',64)) THEN RAISE EXCEPTION 'Cleanup regression'; END IF;
END $$;
ROLLBACK;
