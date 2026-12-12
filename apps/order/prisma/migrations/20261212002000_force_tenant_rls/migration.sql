BEGIN;
-- Preserve existing SECURITY DEFINER/owner migration semantics explicitly.
-- Runtime roles do not inherit or assume order_migrator. No new runtime grant.
DO $security$
DECLARE rel text;
BEGIN
 IF pg_has_role('order_tenant','order_migrator','MEMBER')
 OR pg_has_role('order_control','order_migrator','MEMBER')
 OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('order_tenant','order_control','order_migrator')
            AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN
  RAISE EXCEPTION 'Unsafe Order database role boundary';
 END IF;
 FOREACH rel IN ARRAY ARRAY['outlets','accounts','outlet_settings','opening_hours','categories','menu_items','menu_options','dining_tables','payment_methods','daily_sequences','orders','order_lines','audit_events','catalog_usage','photo_cleanup','subscriptions']
 LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     JOIN pg_roles r ON r.oid=c.relowner
     WHERE n.nspname='public' AND c.relname=rel AND c.relrowsecurity AND r.rolname='order_migrator') THEN
   RAISE EXCEPTION 'Unexpected Order table owner or missing RLS: %', rel;
  END IF;
  EXECUTE format('CREATE POLICY migration_owner_access ON public.%I TO order_migrator USING (true) WITH CHECK (true)',rel);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',rel);
 END LOOP;
END
$security$;
COMMIT;
