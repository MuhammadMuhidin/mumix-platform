BEGIN;
ALTER TABLE tenant_audit_events ALTER COLUMN profile_id DROP NOT NULL,
  ADD COLUMN resource_id uuid, ADD COLUMN changes jsonb,
  ADD CHECK (num_nonnulls(profile_id,resource_id)=1);

CREATE TABLE members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants,
  code text NOT NULL CHECK (length(trim(code)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,code)
);
CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, member_id uuid NOT NULL,
  joined_on date NOT NULL, inactive_on date CHECK (inactive_on > joined_on),
  FOREIGN KEY (tenant_id,member_id) REFERENCES members(tenant_id,id),
  UNIQUE (tenant_id,member_id,joined_on)
);
CREATE UNIQUE INDEX one_open_membership ON memberships(tenant_id,member_id) WHERE inactive_on IS NULL;
CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants,
  name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  direction text NOT NULL CHECK(direction IN ('INCOME','EXPENSE')), archived boolean NOT NULL DEFAULT false,
  UNIQUE (tenant_id,id,direction), UNIQUE (tenant_id,direction,name)
);
CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,
  actor_id uuid NOT NULL, posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  effective_on date NOT NULL, kind text NOT NULL CHECK(kind IN ('OPENING','DIRECT','REVERSAL')),
  direction text NOT NULL CHECK(direction IN ('INCOME','EXPENSE')), amount bigint NOT NULL CHECK(amount>0),
  note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 500), category_id uuid, reversal_of uuid,
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,reversal_of),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES tenants(id,owner_id),
  FOREIGN KEY (tenant_id,category_id,direction) REFERENCES categories(tenant_id,id,direction),
  FOREIGN KEY (tenant_id,reversal_of) REFERENCES ledger_entries(tenant_id,id),
  CHECK ((kind='DIRECT')=(category_id IS NOT NULL)),
  CHECK ((kind='REVERSAL')=(reversal_of IS NOT NULL)),
  CHECK (kind <> 'OPENING' OR direction='INCOME')
);
CREATE UNIQUE INDEX one_opening ON ledger_entries(tenant_id) WHERE kind='OPENING';
CREATE INDEX ledger_by_date ON ledger_entries(tenant_id,effective_on,id);
CREATE FUNCTION check_ledger_entry() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.kind='REVERSAL' AND NOT EXISTS (
    SELECT FROM ledger_entries e WHERE e.tenant_id=NEW.tenant_id AND e.id=NEW.reversal_of
      AND e.kind IN ('OPENING','DIRECT') AND e.direction<>NEW.direction
      AND e.amount=NEW.amount AND e.effective_on<=NEW.effective_on
  ) THEN RAISE EXCEPTION 'invalid reversal' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_ledger BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION check_ledger_entry();

CREATE TABLE contribution_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants,
  name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  recurrence text NOT NULL CHECK(recurrence IN ('MONTHLY','ONCE')), first_due date NOT NULL,
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,name)
);
CREATE TABLE contribution_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, contribution_id uuid NOT NULL,
  valid_from date NOT NULL, amount bigint NOT NULL CHECK(amount>0),
  FOREIGN KEY (tenant_id,contribution_id) REFERENCES contribution_types(tenant_id,id),
  UNIQUE (tenant_id,contribution_id,valid_from), UNIQUE (tenant_id,contribution_id,id,amount)
);
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, member_id uuid NOT NULL,
  contribution_id uuid NOT NULL, rate_id uuid NOT NULL, period date NOT NULL,
  due_on date NOT NULL, amount bigint NOT NULL CHECK(amount>0),
  CHECK (period=date_trunc('month',due_on::timestamp)::date),
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,member_id,contribution_id,period),
  FOREIGN KEY (tenant_id,member_id) REFERENCES members(tenant_id,id),
  FOREIGN KEY (tenant_id,contribution_id,rate_id,amount)
    REFERENCES contribution_rates(tenant_id,contribution_id,id,amount)
);
CREATE INDEX invoices_by_due ON invoices(tenant_id,due_on,id);
CREATE TABLE finance_requests (
  tenant_id uuid NOT NULL REFERENCES tenants, operation text NOT NULL, key uuid NOT NULL,
  fingerprint text NOT NULL, result jsonb NOT NULL, PRIMARY KEY (tenant_id,operation,key)
);
CREATE TABLE receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entry_id uuid NOT NULL,
  digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'), bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 5242880),
  mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png')), stored boolean NOT NULL DEFAULT false,
  FOREIGN KEY (tenant_id,entry_id) REFERENCES ledger_entries(tenant_id,id), UNIQUE (tenant_id,entry_id)
);

DO $policies$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['members','memberships','categories','ledger_entries','contribution_types',
    'contribution_rates','invoices','finance_requests','receipts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('GRANT SELECT,INSERT ON %I TO cash_tenant',tbl);
    EXECUTE format('CREATE POLICY tenant_read ON %I FOR SELECT TO cash_tenant USING (tenant_id=current_tenant())',tbl);
    EXECUTE format('CREATE POLICY tenant_insert ON %I FOR INSERT TO cash_tenant WITH CHECK (tenant_id=current_tenant() AND tenant_writable())',tbl);
    IF tbl IN ('members','memberships','categories','receipts') THEN
      EXECUTE format('CREATE POLICY tenant_update ON %I FOR UPDATE TO cash_tenant USING (tenant_id=current_tenant() AND tenant_writable()) WITH CHECK (tenant_id=current_tenant() AND tenant_writable())',tbl);
    END IF;
  END LOOP;
END $policies$;
GRANT UPDATE(name,code) ON members TO cash_tenant;
GRANT UPDATE(inactive_on) ON memberships TO cash_tenant;
GRANT UPDATE(name,archived) ON categories TO cash_tenant;
GRANT UPDATE(stored) ON receipts TO cash_tenant;

-- Required transaction-local actor/request settings make unaudited writes fail closed.
CREATE FUNCTION audit_finance_change() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE excluded text[] := ARRAY['id','tenant_id','actor_id','name','note','code','digest'];
BEGIN
  INSERT INTO tenant_audit_events(tenant_id,actor_id,resource_id,action,request_id,changes)
  VALUES (NEW.tenant_id,current_setting('cash.actor')::uuid,NEW.id,TG_TABLE_NAME||'.'||TG_OP,
    current_setting('cash.request')::uuid,
    jsonb_build_object('before',to_jsonb(OLD)-excluded,'after',to_jsonb(NEW)-excluded));
  RETURN NULL;
END $$;
DO $audit$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['members','memberships','categories','ledger_entries','contribution_types',
    'contribution_rates','invoices','receipts'] LOOP
    EXECUTE format('CREATE TRIGGER finance_audit AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION audit_finance_change()',tbl);
  END LOOP;
END $audit$;
COMMIT;
