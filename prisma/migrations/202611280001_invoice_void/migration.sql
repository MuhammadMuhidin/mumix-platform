BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE invoices ADD COLUMN voided_at timestamptz;
ALTER TABLE invoices ADD CONSTRAINT invoice_void_unpaid CHECK (voided_at IS NULL OR paid_by IS NULL) NOT VALID;
ALTER TABLE invoices VALIDATE CONSTRAINT invoice_void_unpaid;
GRANT UPDATE(voided_at) ON invoices TO cash_tenant;

CREATE FUNCTION preserve_invoice_void() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.voided_at IS NOT NULL OR OLD.paid_by IS NOT NULL THEN
    RAISE EXCEPTION 'invoice must be open to void' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER invoice_void_once BEFORE UPDATE OF voided_at ON invoices
  FOR EACH ROW EXECUTE FUNCTION preserve_invoice_void();

CREATE OR REPLACE FUNCTION cash_report_totals(t uuid, first_day date, last_day date, as_of date)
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
  FROM invoices WHERE tenant_id=t AND voided_at IS NULL AND (due_on<=last_day OR (paid_by IS NULL AND due_on<as_of))
 )
 SELECT l.opening::text,(l.opening+l.income-l.expense)::text,l.income::text,l.expense::text,
 b.billed::text,b.paid::text,b.unpaid::text,b.period_arrears::text,b.arrears::text,b.paid_count,b.unpaid_count,b.overdue_count
 FROM ledger l CROSS JOIN bills b
$$;

CREATE OR REPLACE FUNCTION proof_invitation(s text,h text) RETURNS SETOF proof_tokens LANGUAGE sql VOLATILE
 SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT k.* FROM proof_tokens k JOIN slug_registry g ON g.tenant_id=k.tenant_id
 JOIN profiles p ON p.tenant_id=k.tenant_id JOIN tenants t ON t.id=k.tenant_id JOIN accounts a ON a.id=t.owner_id
 JOIN invoices i ON (i.tenant_id,i.id)=(k.tenant_id,k.invoice_id)
 WHERE k.token_hash=h AND g.slug=s AND g.locked_at IS NOT NULL AND NOT g.retired
  AND p.status='PUBLISHED' AND p.allow_proofs IS DISTINCT FROM false
  AND a.status='ACTIVE' AND effective_subscription(t.id)='ACTIVE'
  AND k.revoked_at IS NULL AND k.expires_at>clock_timestamp() AND i.paid_by IS NULL AND i.voided_at IS NULL
$$;


COMMIT;
