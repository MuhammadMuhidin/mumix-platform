-- Append-only migration. Application runtime sets a transaction-local tenant after
-- resolving the authenticated actor, public slug, or private reservation token.
-- Control-plane tables (accounts, tenants, sessions, subscriptions, audit, outbox)
-- retain their existing access contract; no global runtime bypass policy is added.
DO $rls$
DECLARE table_name text;
BEGIN
 IF pg_has_role('booking_runtime','booking_migrator','MEMBER') OR EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname IN ('booking_runtime','booking_migrator')
    AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN
  RAISE EXCEPTION 'Unsafe Booking database role boundary';
 END IF;
 FOREACH table_name IN ARRAY ARRAY['services', 'resources', 'service_resources', 'service_sessions', 'session_resources', 'blocks', 'payment_methods', 'bookings', 'reschedules', 'allocations', 'payment_proofs', 'operator_evidence', 'ledger', 'refund_obligations', 'cancellation_requests', 'idempotency', 'media_assets']
 LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' AND c.relname=table_name AND r.rolname='booking_migrator') THEN
   RAISE EXCEPTION 'Unexpected Booking table owner: %', table_name;
  END IF;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
  -- The offline owner must still be able to perform reviewed data migrations.
  EXECUTE format('CREATE POLICY migration_owner_access ON public.%I TO booking_migrator USING (true) WITH CHECK (true)', table_name);
  EXECUTE format($policy$CREATE POLICY booking_tenant_scope ON public.%I
   FOR ALL TO booking_runtime USING (tenant_id = NULLIF(current_setting('booking.tenant_id', true), '')::uuid)
   WITH CHECK (tenant_id = NULLIF(current_setting('booking.tenant_id', true), '')::uuid)$policy$, table_name);
 END LOOP;
END
$rls$;

-- Narrow resolver follows the Cash SECURITY DEFINER pattern. It exposes only
-- tenant and booking identifiers for an exact token digest, never a booking row.
-- The migration owner has an explicit policy; runtime cannot assume that role.
CREATE FUNCTION public.resolve_private_booking(p_hash text)
RETURNS TABLE(tenant_id uuid,id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $resolver$
 SELECT b.tenant_id,b.id FROM public.bookings b
 WHERE p_hash COLLATE "C" ~ '^[0-9a-f]{64}$' AND b.private_token_hash=p_hash
 AND (NULLIF(current_setting('booking.tenant_id',true),'') IS NULL
      OR b.tenant_id=NULLIF(current_setting('booking.tenant_id',true),'')::uuid)
$resolver$;
REVOKE ALL ON FUNCTION public.resolve_private_booking(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_private_booking(text) TO booking_runtime;

-- Append-only records are protected by grants as well as existing triggers.
REVOKE UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.ledger, public.audit_events FROM booking_runtime;
