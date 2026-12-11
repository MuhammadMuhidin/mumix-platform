-- Append-only migration. Application runtime sets a transaction-local tenant after
-- resolving the authenticated actor, public slug, or private reservation token.
-- Control-plane tables (accounts, tenants, sessions, subscriptions, audit, outbox)
-- retain their existing access contract; no global runtime bypass policy is added.
DO $rls$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['services', 'resources', 'service_resources', 'service_sessions', 'session_resources', 'blocks', 'payment_methods', 'bookings', 'reschedules', 'allocations', 'payment_proofs', 'operator_evidence', 'ledger', 'refund_obligations', 'cancellation_requests', 'idempotency', 'media_assets']
 LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
  EXECUTE format($policy$CREATE POLICY booking_tenant_scope ON public.%I
   FOR ALL USING (tenant_id::text = NULLIF(current_setting('booking.tenant_id', true), ''))
   WITH CHECK (tenant_id::text = NULLIF(current_setting('booking.tenant_id', true), ''))$policy$, table_name);
 END LOOP;
END
$rls$;

-- A private token lookup may return only its exact booking before tenant scope is
-- bound. It is SELECT-only; the normal tenant policy remains mandatory for writes.
CREATE POLICY booking_private_token_lookup ON public.bookings FOR SELECT
 USING (NULLIF(current_setting('booking.tenant_id', true), '') IS NULL
   AND private_token_hash = NULLIF(current_setting('booking.private_token_hash', true), ''));
