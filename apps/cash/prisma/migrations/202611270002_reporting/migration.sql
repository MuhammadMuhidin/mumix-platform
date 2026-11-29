BEGIN;
ALTER TABLE profiles
 ADD COLUMN show_balance boolean NOT NULL DEFAULT false,
 ADD COLUMN show_movements boolean NOT NULL DEFAULT false,
 ADD COLUMN show_transactions boolean NOT NULL DEFAULT false,
 ADD COLUMN show_contributions boolean NOT NULL DEFAULT false,
 ADD COLUMN show_payment_status boolean NOT NULL DEFAULT false,
 ADD COLUMN show_reports boolean NOT NULL DEFAULT false,
 ADD COLUMN allow_proofs boolean;
GRANT UPDATE(show_balance,show_movements,show_transactions,show_contributions,
 show_payment_status,show_reports,allow_proofs) ON profiles TO cash_tenant;

-- No private notes or filenames are copied into public history.
CREATE TABLE public_entries (
 tenant_id uuid NOT NULL,
 entry_id uuid NOT NULL,
 visible boolean NOT NULL,
 PRIMARY KEY (tenant_id,entry_id),
 FOREIGN KEY (tenant_id,entry_id) REFERENCES ledger_entries(tenant_id,id) ON DELETE RESTRICT
);
ALTER TABLE public_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON public_entries FOR SELECT TO cash_tenant USING (tenant_id=current_tenant());
CREATE POLICY tenant_insert ON public_entries FOR INSERT TO cash_tenant
 WITH CHECK (tenant_id=current_tenant() AND tenant_writable());
CREATE POLICY tenant_update ON public_entries FOR UPDATE TO cash_tenant
 USING (tenant_id=current_tenant() AND tenant_writable())
 WITH CHECK (tenant_id=current_tenant() AND tenant_writable());
CREATE POLICY report_read ON public_entries FOR SELECT TO cash_migrator USING (tenant_id=current_tenant());
CREATE POLICY report_read ON ledger_entries FOR SELECT TO cash_migrator USING (tenant_id=current_tenant());
GRANT SELECT,INSERT ON public_entries TO cash_tenant;
GRANT UPDATE(visible) ON public_entries TO cash_tenant;

-- One calculator for the dashboard, private reports, and permissioned public summaries.
-- Use numeric sums over BIGINT and serialize the results without rounding.
CREATE FUNCTION cash_report_totals(t uuid, first_day date, last_day date, as_of date)
RETURNS TABLE(opening text, closing text, income text, expense text, billed text,
 paid text, unpaid text, period_arrears text, arrears text, paid_count int, unpaid_count int, overdue_count int)
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 WITH ledger AS (
  SELECT coalesce(sum(CASE WHEN direction='INCOME' THEN amount ELSE -amount END)
    FILTER (WHERE effective_on<first_day),0) AS opening,
   coalesce(sum(amount) FILTER (WHERE direction='INCOME' AND effective_on>=first_day),0) AS income,
   coalesce(sum(amount) FILTER (WHERE direction='EXPENSE' AND effective_on>=first_day),0) AS expense
  FROM ledger_entries WHERE tenant_id=t AND effective_on<=last_day
 ), bills AS (
  SELECT coalesce(sum(amount) FILTER (WHERE due_on BETWEEN first_day AND last_day),0) AS billed,
   coalesce(sum(amount) FILTER (WHERE due_on BETWEEN first_day AND last_day AND paid_by IS NOT NULL),0) AS paid,
   coalesce(sum(amount) FILTER (WHERE due_on BETWEEN first_day AND last_day AND paid_by IS NULL),0) AS unpaid,
   coalesce(sum(amount) FILTER (WHERE due_on BETWEEN first_day AND last_day AND due_on<as_of AND paid_by IS NULL),0) AS period_arrears,
   coalesce(sum(amount) FILTER (WHERE due_on<as_of AND paid_by IS NULL),0) AS arrears,
   count(*) FILTER (WHERE due_on BETWEEN first_day AND last_day AND paid_by IS NOT NULL)::int AS paid_count,
   count(*) FILTER (WHERE due_on BETWEEN first_day AND last_day AND due_on>=as_of AND paid_by IS NULL)::int AS unpaid_count,
   count(*) FILTER (WHERE due_on BETWEEN first_day AND last_day AND due_on<as_of AND paid_by IS NULL)::int AS overdue_count
  FROM invoices WHERE tenant_id=t AND (due_on<=last_day OR (paid_by IS NULL AND due_on<as_of))
 )
 SELECT l.opening::text,(l.opening+l.income-l.expense)::text,l.income::text,l.expense::text,
 b.billed::text,b.paid::text,b.unpaid::text,b.period_arrears::text,b.arrears::text,b.paid_count,b.unpaid_count,b.overdue_count
 FROM ledger l CROSS JOIN bills b
$$;
REVOKE ALL ON FUNCTION cash_report_totals(uuid,date,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cash_report_totals(uuid,date,date,date) TO cash_tenant;

-- The legacy per-invoice opt-in stays valid unless the treasurer explicitly switches uploads off.
CREATE OR REPLACE FUNCTION proof_invitation(s text,h text) RETURNS SETOF proof_tokens LANGUAGE sql VOLATILE
 SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT k.* FROM proof_tokens k JOIN slug_registry g ON g.tenant_id=k.tenant_id
 JOIN profiles p ON p.tenant_id=k.tenant_id JOIN tenants t ON t.id=k.tenant_id JOIN accounts a ON a.id=t.owner_id
 JOIN invoices i ON (i.tenant_id,i.id)=(k.tenant_id,k.invoice_id)
 WHERE k.token_hash=h AND g.slug=s AND g.locked_at IS NOT NULL AND NOT g.retired
  AND p.status='PUBLISHED' AND p.allow_proofs IS DISTINCT FROM false
  AND a.status='ACTIVE' AND effective_subscription(t.id)='ACTIVE'
  AND k.revoked_at IS NULL AND k.expires_at>clock_timestamp() AND i.paid_by IS NULL
$$;

CREATE FUNCTION transparency_snapshot(t uuid, first_day date, last_day date, as_of date, flags boolean[])
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object(
  'opening', CASE WHEN flags[1] THEN v.opening END,
  'balance', CASE WHEN flags[1] THEN v.closing END,
  'income', CASE WHEN flags[2] THEN v.income END,
  'expense', CASE WHEN flags[2] THEN v.expense END,
  'transactions', CASE WHEN flags[3] THEN coalesce((
   SELECT jsonb_agg(jsonb_build_object('day',q.day,'direction',q.direction,'amount',q.amount,'kind',q.kind)
     ORDER BY q.day DESC,q.id DESC)
   FROM (SELECT e.id,e.effective_on::text AS day,e.direction,e.amount::text AS amount,e.kind
    FROM public_entries p JOIN ledger_entries e ON (e.tenant_id,e.id)=(p.tenant_id,p.entry_id)
    WHERE p.tenant_id=t AND p.visible AND e.effective_on BETWEEN first_day AND last_day
    ORDER BY e.effective_on DESC,e.id DESC LIMIT 100) q
  ),'[]'::jsonb) END,
  'contributions', CASE WHEN flags[4] THEN jsonb_build_object('billed',v.billed) END,
  'payments', CASE WHEN flags[5] THEN jsonb_build_object('paid',v.paid,'unpaid',v.unpaid,
    'arrears',v.period_arrears,'paidCount',v.paid_count,'unpaidCount',v.unpaid_count,'overdueCount',v.overdue_count) END
 ) FROM cash_report_totals(t,first_day,last_day,as_of) v
$$;
REVOKE ALL ON FUNCTION transparency_snapshot(uuid,date,date,date,boolean[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION transparency_snapshot(uuid,date,date,date,boolean[]) TO cash_tenant;

-- Anonymous credentials can execute only this slug-scoped projection. The transaction-local
-- tenant context scopes the forced ledger/public-entry policies and is restored before return.
CREATE FUNCTION transparency_for_slug(s text, start_on date, end_on date, is_report boolean)
RETURNS TABLE(name text, slug text, timezone text, "asOf" timestamptz, "from" text, "to" text,
 reports boolean, proof boolean, data jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 p profiles;
 as_of timestamptz := statement_timestamp();
 today date;
 first_day date;
 last_day date;
 has_proof boolean;
 previous_tenant text := current_setting('cash.tenant',true);
BEGIN
 SELECT f.* INTO p FROM portal_for_slug(s) eligible JOIN slug_registry k ON k.slug=eligible.slug
 JOIN profiles f ON f.tenant_id=k.tenant_id;
 IF NOT FOUND OR (is_report AND NOT p.show_reports) THEN RETURN; END IF;
 today := (as_of AT TIME ZONE p.timezone)::date;
 first_day := coalesce(start_on,date_trunc('month',today)::date);
 last_day := least(coalesce(end_on,today),today);
 IF first_day>last_day OR last_day-first_day>365 OR last_day>today THEN RETURN; END IF;
 has_proof := coalesce(p.allow_proofs, EXISTS (
  SELECT FROM proof_tokens k JOIN invoices i ON (i.tenant_id,i.id)=(k.tenant_id,k.invoice_id)
  WHERE k.tenant_id=p.tenant_id AND k.revoked_at IS NULL AND k.expires_at>as_of AND i.paid_by IS NULL
 ));
 PERFORM set_config('cash.tenant',p.tenant_id::text,true);
 RETURN QUERY SELECT p.name,s,p.timezone,as_of,first_day::text,last_day::text,p.show_reports,has_proof,
  CASE WHEN p.show_balance OR p.show_movements OR p.show_transactions OR p.show_contributions OR p.show_payment_status
   THEN transparency_snapshot(p.tenant_id,first_day,last_day,today,
     ARRAY[p.show_balance,p.show_movements,p.show_transactions,p.show_contributions,p.show_payment_status])
  END;
 PERFORM set_config('cash.tenant',coalesce(previous_tenant,''),true);
END $$;
REVOKE ALL ON FUNCTION transparency_for_slug(text,date,date,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION transparency_for_slug(text,date,date,boolean) TO cash_public;
COMMIT;
