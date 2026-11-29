BEGIN;

-- Reserve using the existing (tenant, operation, key) primary key. Completed
-- Phase 2 request results remain immutable and replayable.
GRANT UPDATE(result) ON finance_requests TO cash_tenant;
CREATE POLICY finish_reservation ON finance_requests FOR UPDATE TO cash_tenant
  USING (tenant_id=current_tenant() AND tenant_writable() AND result='{}'::jsonb)
  WITH CHECK (tenant_id=current_tenant() AND tenant_writable() AND jsonb_typeof(result->'id')='string');
CREATE FUNCTION require_request_result() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM finance_requests r WHERE (r.tenant_id,r.operation,r.key)=(NEW.tenant_id,NEW.operation,NEW.key)
    AND jsonb_typeof(r.result->'id')='string') THEN
    RAISE EXCEPTION 'incomplete idempotency reservation' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER completed_request AFTER INSERT ON finance_requests DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.result='{}'::jsonb) EXECUTE FUNCTION require_request_result();

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, member_id uuid NOT NULL,
  received_on date NOT NULL, posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  method text NOT NULL CHECK (method IN ('CASH','TRANSFER')), amount bigint NOT NULL CHECK (amount>0),
  FOREIGN KEY (tenant_id,member_id) REFERENCES members(tenant_id,id),
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,id,member_id)
);
CREATE INDEX payments_by_date ON payments(tenant_id,received_on,id);
ALTER TABLE invoices ADD COLUMN paid_by uuid, ADD UNIQUE (tenant_id,id,member_id,amount);
CREATE TABLE payment_allocations (
  tenant_id uuid NOT NULL, payment_id uuid NOT NULL, invoice_id uuid NOT NULL, member_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount>0),
  PRIMARY KEY (tenant_id,payment_id,invoice_id),
  FOREIGN KEY (tenant_id,payment_id,member_id) REFERENCES payments(tenant_id,id,member_id),
  FOREIGN KEY (tenant_id,invoice_id,member_id,amount) REFERENCES invoices(tenant_id,id,member_id,amount)
);
-- A single pointer on the locked invoice selects its effective full allocation.
ALTER TABLE invoices ADD FOREIGN KEY (tenant_id,paid_by,id)
  REFERENCES payment_allocations(tenant_id,payment_id,invoice_id);
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_kind_check,
  ADD COLUMN payment_id uuid,
  ADD CHECK (kind IN ('OPENING','DIRECT','PAYMENT','REVERSAL')),
  ADD CHECK ((kind<>'PAYMENT' OR (payment_id IS NOT NULL AND direction='INCOME'))
    AND (payment_id IS NULL OR kind IN ('PAYMENT','REVERSAL'))),
  ADD FOREIGN KEY (tenant_id,payment_id) REFERENCES payments(tenant_id,id),
  ADD UNIQUE (tenant_id,payment_id,kind);

CREATE OR REPLACE FUNCTION check_ledger_entry() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.kind='REVERSAL' AND NOT EXISTS (
    SELECT FROM ledger_entries e WHERE e.tenant_id=NEW.tenant_id AND e.id=NEW.reversal_of
      AND e.kind<>'REVERSAL' AND e.direction<>NEW.direction AND e.amount=NEW.amount
      AND e.payment_id IS NOT DISTINCT FROM NEW.payment_id AND e.effective_on<=NEW.effective_on
  ) THEN RAISE EXCEPTION 'invalid reversal' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;

CREATE TABLE proof_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, invoice_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '24 hours'),
  revoked_at timestamptz, UNIQUE (tenant_id,id,invoice_id),
  FOREIGN KEY (tenant_id,invoice_id) REFERENCES invoices(tenant_id,id)
);
CREATE UNIQUE INDEX one_invoice_invitation ON proof_tokens(tenant_id,invoice_id) WHERE revoked_at IS NULL;
CREATE TABLE payment_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, invoice_id uuid NOT NULL,
  token_id uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')), bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 5242880),
  ready boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT 'PENDING',
  reviewer_id uuid, reviewed_at timestamptz, reason text, payment_id uuid, UNIQUE (tenant_id,payment_id),
  FOREIGN KEY (tenant_id,token_id,invoice_id) REFERENCES proof_tokens(tenant_id,id,invoice_id),
  FOREIGN KEY (tenant_id,payment_id,invoice_id) REFERENCES payment_allocations(tenant_id,payment_id,invoice_id),
  FOREIGN KEY (tenant_id,reviewer_id) REFERENCES tenants(id,owner_id),
  CHECK ((status='PENDING' AND num_nonnulls(reviewer_id,reviewed_at,reason,payment_id)=0)
    OR (ready AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL AND (
      (status='APPROVED' AND payment_id IS NOT NULL AND reason IS NULL) OR
      (status='REJECTED' AND payment_id IS NULL AND reason IS NOT NULL AND length(trim(reason)) BETWEEN 1 AND 500))))
);
CREATE INDEX proof_queue ON payment_proofs(tenant_id,status,created_at) WHERE ready;
CREATE FUNCTION proof_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.status<>'PENDING' OR (OLD.ready AND NOT NEW.ready) OR
     (NEW.status<>'PENDING' AND NOT OLD.ready) THEN
    RAISE EXCEPTION 'invalid proof transition' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER proof_transition BEFORE UPDATE ON payment_proofs FOR EACH ROW EXECUTE FUNCTION proof_transition();

DO $rls$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['payments','payment_allocations','proof_tokens','payment_proofs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('GRANT SELECT ON %I TO cash_tenant',tbl);
    EXECUTE format('CREATE POLICY tenant_read ON %I FOR SELECT TO cash_tenant USING (tenant_id=current_tenant())',tbl);
    IF tbl<>'payment_proofs' THEN
      EXECUTE format('GRANT INSERT ON %I TO cash_tenant',tbl);
      EXECUTE format('CREATE POLICY tenant_insert ON %I FOR INSERT TO cash_tenant WITH CHECK (tenant_id=current_tenant() AND tenant_writable())',tbl);
    END IF;
  END LOOP;
  FOREACH tbl IN ARRAY ARRAY['invoices','payment_proofs','proof_tokens'] LOOP
    EXECUTE format('CREATE POLICY tenant_update ON %I FOR UPDATE TO cash_tenant USING (tenant_id=current_tenant() AND tenant_writable()) WITH CHECK (tenant_id=current_tenant() AND tenant_writable())',tbl);
  END LOOP;
END $rls$;
GRANT UPDATE(paid_by) ON invoices TO cash_tenant;
GRANT UPDATE(revoked_at) ON proof_tokens TO cash_tenant;
GRANT UPDATE(status,reviewer_id,reviewed_at,reason,payment_id) ON payment_proofs TO cash_tenant;

-- One snapshot is used both for operator reconciliation and commit-time checks.
CREATE VIEW payment_integrity WITH (security_invoker=true) AS
SELECT p.tenant_id,p.id AS payment_id, p.amount AS paid, a.total AS allocated,
  a.active_count,a.invoice_count,l.amount AS income,r.amount AS reversal,
  l.id IS NULL OR l.amount<>p.amount OR l.direction<>'INCOME' OR l.effective_on<>p.received_on AS ledger_mismatch,
  a.total<>p.amount OR a.snapshot_mismatch AS allocation_mismatch,
  a.active_count<>CASE WHEN r.id IS NULL THEN a.invoice_count ELSE 0 END AS invoice_mismatch,
  r.id IS NOT NULL AND (r.amount<>p.amount OR r.direction<>'EXPENSE' OR r.reversal_of IS DISTINCT FROM l.id) AS reversal_mismatch
FROM payments p
LEFT JOIN ledger_entries l ON (l.tenant_id,l.payment_id,l.kind)=(p.tenant_id,p.id,'PAYMENT')
LEFT JOIN ledger_entries r ON (r.tenant_id,r.payment_id,r.kind)=(p.tenant_id,p.id,'REVERSAL')
CROSS JOIN LATERAL (
  SELECT coalesce(sum(b.amount),0) AS total,count(*) AS invoice_count,
    coalesce(bool_or(i.id IS NULL OR i.amount<>b.amount OR i.member_id<>p.member_id OR b.member_id<>p.member_id),false) AS snapshot_mismatch,
    count(*) FILTER (WHERE i.paid_by=p.id) AS active_count
  FROM payment_allocations b LEFT JOIN invoices i ON (i.tenant_id,i.id)=(b.tenant_id,b.invoice_id)
  WHERE (b.tenant_id,b.payment_id)=(p.tenant_id,p.id)
) a;
GRANT SELECT ON payment_integrity TO cash_tenant;
CREATE FUNCTION require_balanced_payment(t uuid,p uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF p IS NULL THEN RETURN; END IF;
  IF current_tenant() IS DISTINCT FROM t OR NOT tenant_writable() OR EXISTS (SELECT FROM payment_integrity WHERE tenant_id=t AND payment_id=p
    AND (allocation_mismatch OR invoice_mismatch OR ledger_mismatch OR reversal_mismatch)) THEN
    RAISE EXCEPTION 'unbalanced or ineligible settlement' USING ERRCODE='23514';
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION require_balanced_payment(uuid,uuid) TO cash_tenant;
CREATE FUNCTION check_settlement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_TABLE_NAME='payments' THEN PERFORM require_balanced_payment(NEW.tenant_id,NEW.id);
  ELSIF TG_TABLE_NAME='invoices' THEN
    PERFORM require_balanced_payment(NEW.tenant_id,OLD.paid_by);
    PERFORM require_balanced_payment(NEW.tenant_id,NEW.paid_by);
  ELSE PERFORM require_balanced_payment(NEW.tenant_id,NEW.payment_id);
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_balance AFTER INSERT ON payments DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_settlement();
CREATE CONSTRAINT TRIGGER allocation_balance AFTER INSERT ON payment_allocations DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_settlement();
CREATE CONSTRAINT TRIGGER ledger_balance AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.payment_id IS NOT NULL) EXECUTE FUNCTION check_settlement();
CREATE CONSTRAINT TRIGGER invoice_balance AFTER UPDATE ON invoices DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.paid_by IS DISTINCT FROM NEW.paid_by) EXECUTE FUNCTION check_settlement();
CREATE TRIGGER finance_audit AFTER INSERT ON payments FOR EACH ROW EXECUTE FUNCTION audit_finance_change();

-- Proofs have an anonymous submitter and an authenticated reviewer. Keep bearer hashes,
-- file digests and free text out of activity payloads.
ALTER TABLE tenant_audit_events ALTER COLUMN actor_id DROP NOT NULL,
  ADD CHECK (actor_id IS NOT NULL OR action='PROOF_SUBMITTED');
CREATE FUNCTION audit_proof_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  INSERT INTO tenant_audit_events(tenant_id,actor_id,resource_id,action,request_id)
  VALUES(NEW.tenant_id,current_setting('cash.actor')::uuid,NEW.id,
    CASE WHEN TG_TABLE_NAME='proof_tokens' THEN 'PROOF_TOKEN_'||TG_OP ELSE 'PROOF_'||(to_jsonb(NEW)->>'status') END,
    current_setting('cash.request')::uuid);
  RETURN NULL;
END $$;
CREATE TRIGGER token_audit AFTER INSERT OR UPDATE ON proof_tokens FOR EACH ROW EXECUTE FUNCTION audit_proof_action();
CREATE TRIGGER review_audit AFTER UPDATE OF status ON payment_proofs FOR EACH ROW EXECUTE FUNCTION audit_proof_action();

-- Only the fixed definer capability may resolve a visitor token or stage its single file.
CREATE POLICY resolver_read ON proof_tokens FOR SELECT TO cash_migrator USING (true);
CREATE POLICY resolver_read ON invoices FOR SELECT TO cash_migrator USING (true);
CREATE POLICY submit_read ON payment_proofs FOR SELECT TO cash_migrator USING (true);
CREATE POLICY submit_insert ON payment_proofs FOR INSERT TO cash_migrator WITH CHECK (status='PENDING' AND NOT ready);
CREATE POLICY submit_ready ON payment_proofs FOR UPDATE TO cash_migrator USING (status='PENDING') WITH CHECK (status='PENDING');
CREATE POLICY submit_audit ON tenant_audit_events FOR INSERT TO cash_migrator WITH CHECK (actor_id IS NULL AND action='PROOF_SUBMITTED');
CREATE FUNCTION proof_invitation(s text,h text) RETURNS SETOF proof_tokens LANGUAGE sql VOLATILE
  SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT k.* FROM proof_tokens k JOIN slug_registry g ON g.tenant_id=k.tenant_id
  JOIN profiles p ON p.tenant_id=k.tenant_id JOIN tenants t ON t.id=k.tenant_id JOIN accounts a ON a.id=t.owner_id
  JOIN invoices i ON (i.tenant_id,i.id)=(k.tenant_id,k.invoice_id)
  WHERE k.token_hash=h AND g.slug=s AND g.locked_at IS NOT NULL AND NOT g.retired
    AND p.status='PUBLISHED' AND a.status='ACTIVE' AND effective_subscription(t.id)='ACTIVE'
    AND k.revoked_at IS NULL AND k.expires_at>clock_timestamp() AND i.paid_by IS NULL
$$;
CREATE FUNCTION has_proof_invitation(s text,h text) RETURNS boolean LANGUAGE sql VOLATILE
  SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT EXISTS(SELECT FROM proof_invitation(s,h))
$$;
CREATE FUNCTION submit_proof(s text,h text,d text,m text,n integer,finish boolean,request uuid)
RETURNS TABLE(tenant_id uuid,id uuid,ready boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE k proof_tokens; f payment_proofs;
BEGIN
  SELECT * INTO k FROM proof_invitation(s,h);
  IF NOT FOUND THEN RETURN; END IF;
  -- Same order as principal/lock_tenant. Re-resolve after waiting, including expiry and revocation.
  PERFORM FROM accounts a JOIN tenants t ON t.owner_id=a.id WHERE t.id=k.tenant_id FOR SHARE OF a;
  PERFORM lock_tenant(k.tenant_id);
  SELECT * INTO k FROM proof_invitation(s,h);
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT finish THEN
    INSERT INTO payment_proofs(tenant_id,invoice_id,token_id,digest,mime,bytes)
    VALUES(k.tenant_id,k.invoice_id,k.id,d,m,n) ON CONFLICT (token_id) DO NOTHING;
  END IF;
  SELECT * INTO f FROM payment_proofs p WHERE p.token_id=k.id AND p.digest=d AND p.mime=m AND p.bytes=n;
  IF NOT FOUND THEN RETURN; END IF;
  IF finish AND NOT f.ready THEN
    UPDATE payment_proofs p SET ready=true WHERE p.id=f.id;
    INSERT INTO tenant_audit_events(tenant_id,resource_id,action,request_id)
      VALUES(k.tenant_id,f.id,'PROOF_SUBMITTED',request);
    f.ready := true;
  END IF;
  RETURN QUERY SELECT f.tenant_id,f.id,f.ready;
END $$;
REVOKE ALL ON FUNCTION proof_invitation(text,text),has_proof_invitation(text,text),
  submit_proof(text,text,text,text,integer,boolean,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION has_proof_invitation(text,text),submit_proof(text,text,text,text,integer,boolean,uuid) TO cash_public;
COMMIT;
