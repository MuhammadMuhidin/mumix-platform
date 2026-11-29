BEGIN;
SET LOCAL lock_timeout = '5s';
-- Booking is a reservation, never a cash receipt. State follows the linked invoice.
CREATE TABLE invoice_bookings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, invoice_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), cancelled_at timestamptz,
 FOREIGN KEY (tenant_id,invoice_id) REFERENCES invoices(tenant_id,id)
);
CREATE UNIQUE INDEX one_active_booking ON invoice_bookings(tenant_id,invoice_id) WHERE cancelled_at IS NULL;
ALTER TABLE invoice_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_bookings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON invoice_bookings FOR SELECT TO cash_tenant USING (tenant_id=current_tenant());
CREATE POLICY tenant_insert ON invoice_bookings FOR INSERT TO cash_tenant WITH CHECK (tenant_id=current_tenant() AND tenant_writable());
CREATE POLICY tenant_cancel ON invoice_bookings FOR UPDATE TO cash_tenant
 USING (tenant_id=current_tenant() AND tenant_writable() AND cancelled_at IS NULL)
 WITH CHECK (tenant_id=current_tenant() AND tenant_writable() AND cancelled_at IS NOT NULL);
GRANT SELECT,INSERT ON invoice_bookings TO cash_tenant;
GRANT UPDATE(cancelled_at) ON invoice_bookings TO cash_tenant;

-- Explicit public text, never copied automatically from the private ledger note.
ALTER TABLE public_entries ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description)<=200);
GRANT UPDATE(description) ON public_entries TO cash_tenant;
CREATE OR REPLACE FUNCTION transparency_snapshot(t uuid, first_day date, last_day date, as_of date, flags boolean[])
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object(
  'opening', CASE WHEN flags[1] THEN v.opening END,
  'balance', CASE WHEN flags[1] THEN v.closing END,
  'income', CASE WHEN flags[2] THEN v.income END,
  'expense', CASE WHEN flags[2] THEN v.expense END,
  'transactions', CASE WHEN flags[3] THEN coalesce((
   SELECT jsonb_agg(jsonb_build_object('day',q.day,'direction',q.direction,'amount',q.amount,'kind',q.kind) || CASE WHEN q.description<>'' THEN jsonb_build_object('description',q.description) ELSE '{}'::jsonb END
     ORDER BY q.day DESC,q.id DESC)
   FROM (SELECT e.id,e.effective_on::text AS day,e.direction,e.amount::text AS amount,e.kind,p.description
    FROM public_entries p JOIN ledger_entries e ON (e.tenant_id,e.id)=(p.tenant_id,p.entry_id)
    WHERE p.tenant_id=t AND p.visible AND e.effective_on BETWEEN first_day AND last_day
    ORDER BY e.effective_on DESC,e.id DESC LIMIT 100) q
  ),'[]'::jsonb) END,
  'contributions', CASE WHEN flags[4] THEN jsonb_build_object('billed',v.billed) END,
  'payments', CASE WHEN flags[5] THEN jsonb_build_object('paid',v.paid,'unpaid',v.unpaid,
    'arrears',v.period_arrears,'paidCount',v.paid_count,'unpaidCount',v.unpaid_count,'overdueCount',v.overdue_count) END
 ) FROM cash_report_totals(t,first_day,last_day,as_of) v
$$;
COMMIT;
