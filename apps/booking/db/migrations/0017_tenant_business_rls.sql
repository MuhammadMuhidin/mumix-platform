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

-- A private token lookup may return only its exact booking before tenant scope is
-- bound. It is SELECT-only; the normal tenant policy remains mandatory for writes.
CREATE POLICY booking_private_token_lookup ON public.bookings FOR SELECT TO booking_runtime
 USING (NULLIF(current_setting('booking.tenant_id', true), '') IS NULL
   AND private_token_hash = NULLIF(current_setting('booking.private_token_hash', true), ''));

-- Append-only records are protected by grants as well as existing triggers.
REVOKE UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.ledger, public.audit_events FROM booking_runtime;
