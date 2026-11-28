BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE invoices DROP CONSTRAINT invoices_tenant_id_member_id_contribution_id_period_key;
CREATE UNIQUE INDEX one_live_invoice
  ON invoices(tenant_id,member_id,contribution_id,period) WHERE voided_at IS NULL;
CREATE INDEX invoice_period_history ON invoices(tenant_id,member_id,contribution_id,period);

-- Older versions let an open invoice outlive the membership covering its due
-- date. Repair unpaid rows and revoke their invitations without changing any
-- paid invoice, allocation, or ledger row. The migration writes a system audit
-- event per invoice, so existing customer triggers are suspended only for this
-- transaction. The migration role is the owner of all four tables.
ALTER TABLE tenant_audit_events DROP CONSTRAINT tenant_audit_events_check1;
ALTER TABLE tenant_audit_events ADD CONSTRAINT tenant_audit_actor_required
  CHECK (actor_id IS NOT NULL OR action IN ('PROOF_SUBMITTED','INVOICE_MEMBERSHIP_CORRECTION'));
ALTER POLICY tenant_insert ON tenant_audit_events
  WITH CHECK (tenant_id=current_tenant() AND tenant_writable() AND action<>'INVOICE_MEMBERSHIP_CORRECTION');

ALTER TABLE memberships NO FORCE ROW LEVEL SECURITY;
ALTER TABLE invoices NO FORCE ROW LEVEL SECURITY;
ALTER TABLE proof_tokens NO FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_audit_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE invoices DISABLE TRIGGER finance_audit;
ALTER TABLE proof_tokens DISABLE TRIGGER token_audit;

WITH cancelled AS (
  UPDATE invoices i SET voided_at=statement_timestamp()
  WHERE i.paid_by IS NULL AND i.voided_at IS NULL
    AND NOT EXISTS (SELECT FROM memberships m
      WHERE (m.tenant_id,m.member_id)=(i.tenant_id,i.member_id)
        AND m.joined_on<=i.due_on AND (m.inactive_on IS NULL OR m.inactive_on>i.due_on))
  RETURNING tenant_id,id,voided_at
), revoked AS (
  UPDATE proof_tokens k SET revoked_at=i.voided_at FROM cancelled i
  WHERE (k.tenant_id,k.invoice_id)=(i.tenant_id,i.id) AND k.revoked_at IS NULL
  RETURNING k.tenant_id,k.invoice_id
), revocation_counts AS (
  SELECT tenant_id,invoice_id,count(*) AS total FROM revoked GROUP BY tenant_id,invoice_id
)
INSERT INTO tenant_audit_events(tenant_id,resource_id,action,request_id,changes)
SELECT i.tenant_id,i.id,'INVOICE_MEMBERSHIP_CORRECTION',gen_random_uuid(),
  jsonb_build_object('voided_at',i.voided_at,'revoked_invitations',coalesce(r.total,0))
FROM cancelled i LEFT JOIN revocation_counts r ON (r.tenant_id,r.invoice_id)=(i.tenant_id,i.id);

ALTER TABLE proof_tokens ENABLE TRIGGER token_audit;
ALTER TABLE invoices ENABLE TRIGGER finance_audit;
ALTER TABLE tenant_audit_events FORCE ROW LEVEL SECURITY;
ALTER TABLE proof_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
COMMIT;
