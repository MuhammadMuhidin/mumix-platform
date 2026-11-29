BEGIN;
SET LOCAL lock_timeout = '5s';

-- Existing portals retain their old policy until the treasurer explicitly opts in.
ALTER TABLE profiles ADD COLUMN self_service_proofs boolean NOT NULL DEFAULT false,
 ADD COLUMN show_member_details boolean NOT NULL DEFAULT false;
GRANT UPDATE(self_service_proofs,show_member_details) ON profiles TO cash_tenant;

ALTER TABLE payment_proofs ALTER COLUMN token_id DROP NOT NULL;
ALTER TABLE payment_proofs ADD CONSTRAINT proof_invoice_tenant_fk
 FOREIGN KEY (tenant_id,invoice_id) REFERENCES invoices(tenant_id,id) NOT VALID;
ALTER TABLE payment_proofs VALIDATE CONSTRAINT proof_invoice_tenant_fk;
ALTER TABLE payment_proofs ADD CONSTRAINT payment_proofs_tenant_id_key UNIQUE (tenant_id,id);
-- SQL-managed relation for one transfer proof covering multiple invoices.
CREATE TABLE proof_invoice_items (
 tenant_id uuid NOT NULL, proof_id uuid NOT NULL, invoice_id uuid NOT NULL,
 PRIMARY KEY (tenant_id,proof_id,invoice_id),
 FOREIGN KEY (tenant_id,proof_id) REFERENCES payment_proofs(tenant_id,id),
 FOREIGN KEY (tenant_id,invoice_id) REFERENCES invoices(tenant_id,id)
);
CREATE INDEX proof_items_invoice ON proof_invoice_items(tenant_id,invoice_id);
ALTER TABLE proof_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE proof_invoice_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON proof_invoice_items FOR SELECT TO cash_tenant USING (tenant_id=current_tenant());
CREATE POLICY definer_read ON proof_invoice_items FOR SELECT TO cash_migrator USING (true);
CREATE POLICY definer_insert ON proof_invoice_items FOR INSERT TO cash_migrator WITH CHECK (tenant_id=current_tenant());
GRANT SELECT ON proof_invoice_items TO cash_tenant;
CREATE FUNCTION check_proof_allocations() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status='APPROVED' AND EXISTS (
  SELECT FROM proof_invoice_items x WHERE x.tenant_id=NEW.tenant_id AND x.proof_id=NEW.id
  AND NOT EXISTS (SELECT FROM payment_allocations a WHERE (a.tenant_id,a.payment_id,a.invoice_id)=(x.tenant_id,NEW.payment_id,x.invoice_id))
 ) THEN RAISE EXCEPTION 'proof allocations incomplete' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER proof_allocation_guard BEFORE UPDATE OF status ON payment_proofs
 FOR EACH ROW EXECUTE FUNCTION check_proof_allocations();

CREATE INDEX proof_invoice_pending ON payment_proofs(tenant_id,invoice_id,created_at)
 WHERE status='PENDING';
CREATE POLICY member_public_lookup ON members FOR SELECT TO cash_migrator USING (tenant_id=current_tenant());
CREATE POLICY contribution_public_lookup ON contribution_types FOR SELECT TO cash_migrator USING (tenant_id=current_tenant());
CREATE POLICY payment_public_lookup ON payments FOR SELECT TO cash_migrator USING (tenant_id=current_tenant());

CREATE FUNCTION self_service_enabled(s text) RETURNS boolean
 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT FROM portal_for_slug(s) v JOIN slug_registry g ON g.slug=v.slug
 JOIN profiles p ON p.tenant_id=g.tenant_id WHERE p.allow_proofs IS TRUE AND p.self_service_proofs)
$$;
CREATE FUNCTION member_details_enabled(s text) RETURNS boolean
 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT FROM portal_for_slug(s) v JOIN slug_registry g ON g.slug=v.slug
 JOIN profiles p ON p.tenant_id=g.tenant_id WHERE p.show_member_details)
$$;

-- Member code identifies a record; it is not authentication. The treasurer explicitly
-- enables this limited projection. No member names, private notes or files are returned.
CREATE FUNCTION public_proof_options(s text, member_code text, selected_month date)
 RETURNS TABLE(id uuid, contribution text, amount text, period text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t uuid; prior text := current_setting('cash.tenant',true);
BEGIN
 SELECT g.tenant_id INTO t FROM slug_registry g WHERE g.slug=s AND self_service_enabled(s);
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM set_config('cash.tenant',t::text,true);
 RETURN QUERY SELECT i.id,c.name,i.amount::text,to_char(i.period,'YYYY-MM') FROM invoices i
 JOIN members m ON (m.tenant_id,m.id)=(i.tenant_id,i.member_id)
 JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id)
 WHERE i.tenant_id=t AND m.code=member_code AND (selected_month IS NULL OR i.period=selected_month)
 AND i.paid_by IS NULL AND i.voided_at IS NULL
 AND NOT EXISTS (SELECT FROM payment_proofs f WHERE f.tenant_id=t AND (f.invoice_id=i.id OR EXISTS (SELECT FROM proof_invoice_items x WHERE (x.tenant_id,x.proof_id,x.invoice_id)=(f.tenant_id,f.id,i.id)))
   AND f.status='PENDING' AND f.ready)
 ORDER BY c.name,i.id LIMIT 50;
 PERFORM set_config('cash.tenant',coalesce(prior,''),true);
END $$;

-- Only fixed, slug-scoped definer functions may reserve and finish an anonymous proof.
-- Recheck entitlement, visibility, member and invoice under the existing tenant lock.
-- Same-file retries reuse the reservation; pending ready evidence cannot be replaced.
CREATE FUNCTION submit_self_proof(s text, member_code text, selected_month date, selected_invoices uuid[],
 d text,m text,n integer,finish boolean,request uuid)
 RETURNS TABLE(tenant_id uuid,id uuid,ready boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t uuid; f payment_proofs; wanted uuid[]; existing uuid[];
 prior text := current_setting('cash.tenant',true);
BEGIN
 IF cardinality(selected_invoices) IS NULL OR cardinality(selected_invoices) NOT BETWEEN 1 AND 50 THEN RETURN; END IF;
 SELECT array_agg(DISTINCT x ORDER BY x) INTO wanted FROM unnest(selected_invoices) x;
 IF cardinality(wanted)<>cardinality(selected_invoices) OR array_position(wanted,NULL) IS NOT NULL THEN RETURN; END IF;
 SELECT g.tenant_id INTO t FROM slug_registry g WHERE g.slug=s AND self_service_enabled(s);
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM FROM accounts a JOIN tenants x ON x.owner_id=a.id WHERE x.id=t FOR SHARE OF a;
 PERFORM lock_tenant(t);
 IF NOT self_service_enabled(s) THEN RETURN; END IF;
 PERFORM set_config('cash.tenant',t::text,true);
 IF (SELECT count(*) FROM invoices i JOIN members v ON (v.tenant_id,v.id)=(i.tenant_id,i.member_id)
  WHERE i.tenant_id=t AND i.id=ANY(wanted) AND v.code=member_code
  AND (selected_month IS NULL OR i.period=selected_month)
  AND i.paid_by IS NULL AND i.voided_at IS NULL)<>cardinality(wanted) THEN
  PERFORM set_config('cash.tenant',coalesce(prior,''),true); RETURN;
 END IF;
 SELECT * INTO f FROM payment_proofs p WHERE p.tenant_id=t
 AND (p.invoice_id=ANY(wanted) OR EXISTS (SELECT FROM proof_invoice_items x
  WHERE x.tenant_id=t AND x.proof_id=p.id AND x.invoice_id=ANY(wanted)))
 AND p.status='PENDING' AND (p.ready OR p.created_at>clock_timestamp()-interval '24 hours')
 ORDER BY p.ready DESC,p.created_at DESC,p.id LIMIT 1;
 IF FOUND THEN
  SELECT array_agg(x.invoice_id ORDER BY x.invoice_id) INTO existing FROM proof_invoice_items x WHERE x.tenant_id=t AND x.proof_id=f.id;
  IF f.token_id IS NOT NULL OR existing IS DISTINCT FROM wanted OR f.digest<>d OR f.mime<>m OR f.bytes<>n THEN
   PERFORM set_config('cash.tenant',coalesce(prior,''),true); RETURN;
  END IF;
 ELSIF NOT finish THEN
  INSERT INTO payment_proofs(tenant_id,invoice_id,digest,mime,bytes)
  VALUES(t,wanted[1],d,m,n) RETURNING * INTO f;
  INSERT INTO proof_invoice_items(tenant_id,proof_id,invoice_id) SELECT t,f.id,x FROM unnest(wanted) x;
 ELSE
  PERFORM set_config('cash.tenant',coalesce(prior,''),true); RETURN;
 END IF;
 IF finish AND NOT f.ready THEN
  UPDATE payment_proofs p SET ready=true WHERE p.id=f.id AND p.tenant_id=t;
  INSERT INTO tenant_audit_events(tenant_id,resource_id,action,request_id)
   VALUES(t,f.id,'PROOF_SUBMITTED',request);
  f.ready := true;
 END IF;
 RETURN QUERY SELECT f.tenant_id,f.id,f.ready;
 PERFORM set_config('cash.tenant',coalesce(prior,''),true);
END $$;

-- Legacy codes remain available only for portals which have not opted into self-service.
CREATE OR REPLACE FUNCTION proof_invitation(s text,h text) RETURNS SETOF proof_tokens LANGUAGE sql VOLATILE
 SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT k.* FROM proof_tokens k JOIN slug_registry g ON g.tenant_id=k.tenant_id
 JOIN profiles p ON p.tenant_id=k.tenant_id JOIN tenants t ON t.id=k.tenant_id JOIN accounts a ON a.id=t.owner_id
 JOIN invoices i ON (i.tenant_id,i.id)=(k.tenant_id,k.invoice_id)
 WHERE k.token_hash=h AND g.slug=s AND g.locked_at IS NOT NULL AND NOT g.retired
 AND p.status='PUBLISHED' AND p.allow_proofs IS DISTINCT FROM false AND NOT p.self_service_proofs
 AND a.status='ACTIVE' AND effective_subscription(t.id)='ACTIVE'
 AND k.revoked_at IS NULL AND k.expires_at>clock_timestamp() AND i.paid_by IS NULL AND i.voided_at IS NULL
 AND NOT EXISTS (SELECT FROM payment_proofs f WHERE f.tenant_id=k.tenant_id AND (f.invoice_id=i.id OR EXISTS (SELECT FROM proof_invoice_items x WHERE (x.tenant_id,x.proof_id,x.invoice_id)=(f.tenant_id,f.id,i.id)))
  AND f.token_id IS NULL AND f.status='PENDING' AND (f.ready OR f.created_at>clock_timestamp()-interval '24 hours'))
$$;

-- Separate explicit public member/receipt opt-in. No private proof contents or rejection reasons.
CREATE FUNCTION public_member_invoices(s text, selected_month date, search_text text, overdue_only boolean,
 page_offset integer, selected_invoice uuid)
 RETURNS TABLE(id uuid, member_name text, member_code text, contribution text, period text,
 due_on text, amount text, status text, received_on text, timezone text, "asOf" timestamptz)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t uuid; tz text; today date; snapshot timestamptz := statement_timestamp();
 prior text := current_setting('cash.tenant',true);
BEGIN
 SELECT g.tenant_id,p.timezone INTO t,tz FROM slug_registry g JOIN profiles p ON p.tenant_id=g.tenant_id
 WHERE g.slug=s AND member_details_enabled(s);
 IF NOT FOUND THEN RETURN; END IF;
 today := (snapshot AT TIME ZONE tz)::date;
 PERFORM set_config('cash.tenant',t::text,true);
 RETURN QUERY SELECT i.id,m.name,m.code,c.name,to_char(i.period,'YYYY-MM'),i.due_on::text,i.amount::text,
 CASE WHEN i.paid_by IS NOT NULL THEN 'PAID'
  WHEN EXISTS (SELECT FROM payment_proofs f WHERE f.tenant_id=t AND (f.invoice_id=i.id OR EXISTS (SELECT FROM proof_invoice_items x WHERE (x.tenant_id,x.proof_id,x.invoice_id)=(f.tenant_id,f.id,i.id))) AND f.ready AND f.status='PENDING') THEN 'PENDING'
  WHEN i.due_on<today THEN 'OVERDUE' ELSE 'UNPAID' END,
 p.received_on::text,tz,snapshot
 FROM invoices i JOIN members m ON (m.tenant_id,m.id)=(i.tenant_id,i.member_id)
 JOIN contribution_types c ON (c.tenant_id,c.id)=(i.tenant_id,i.contribution_id)
 LEFT JOIN payments p ON (p.tenant_id,p.id)=(i.tenant_id,i.paid_by)
 WHERE i.tenant_id=t AND i.voided_at IS NULL
 AND (selected_invoice IS NULL OR (i.id=selected_invoice AND i.paid_by IS NOT NULL))
 AND (selected_month IS NULL OR i.period=selected_month)
 AND (NOT overdue_only OR (i.paid_by IS NULL AND i.due_on<today))
 AND strpos(lower(m.name||' '||m.code||' '||c.name),lower(search_text))>0
 ORDER BY i.due_on DESC,m.code,i.id LIMIT 51 OFFSET greatest(0,least(page_offset,50000));
 PERFORM set_config('cash.tenant',coalesce(prior,''),true);
END $$;
REVOKE ALL ON FUNCTION self_service_enabled(text),member_details_enabled(text),
 public_proof_options(text,text,date),submit_self_proof(text,text,date,uuid[],text,text,integer,boolean,uuid),
 public_member_invoices(text,date,text,boolean,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION self_service_enabled(text),member_details_enabled(text),
 public_proof_options(text,text,date),submit_self_proof(text,text,date,uuid[],text,text,integer,boolean,uuid),
 public_member_invoices(text,date,text,boolean,integer,uuid) TO cash_public;
COMMIT;
