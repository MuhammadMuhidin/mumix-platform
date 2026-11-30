-- Run in a dedicated Booking database. All business references carry tenant_id.
CREATE TABLE tenants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE,
 name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
 timezone text NOT NULL DEFAULT 'Asia/Jakarta',
 publication text NOT NULL DEFAULT 'draft' CHECK (publication IN ('draft','live','paused')),
 published_at timestamptz, suspension text NOT NULL DEFAULT 'none' CHECK (suspension IN ('none','limited','blocked')),
 suspended_reason text, expires_at timestamptz,
 config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(config)='object'),
 CHECK (slug IS NULL OR (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 3 AND 63 AND slug NOT IN ('admin','login','dashboard','api','health','status','assets','preview','_next'))),
 CHECK (publication='draft' OR (published_at IS NOT NULL AND slug IS NOT NULL))
);
CREATE FUNCTION preserve_slug() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.published_at IS NOT NULL AND (NEW.slug IS DISTINCT FROM OLD.slug OR NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.publication='draft') THEN
  RAISE EXCEPTION 'published slug is immutable';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER immutable_slug BEFORE UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION preserve_slug();
CREATE TABLE accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid REFERENCES tenants(id),
 role text NOT NULL CHECK(role IN ('admin','owner','staff')),
 username text NOT NULL UNIQUE CHECK(username=lower(username)), password_hash text NOT NULL,
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((role='admin')=(tenant_id IS NULL)), UNIQUE(tenant_id,id)
);
CREATE UNIQUE INDEX one_owner_per_tenant ON accounts(tenant_id) WHERE role='owner';
CREATE TABLE sessions (
 token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE packages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, description text NOT NULL,
 price bigint NOT NULL CHECK(price>=0), duration_days integer NOT NULL CHECK(duration_days>0),
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id),
 package_id uuid NOT NULL REFERENCES packages(id), snapshot jsonb NOT NULL,
 start_at timestamptz NOT NULL, end_at timestamptz NOT NULL CHECK(end_at>start_at),
 activated_by uuid NOT NULL REFERENCES accounts(id), reference text NOT NULL,
 UNIQUE(tenant_id,reference)
);
CREATE TABLE services (
 tenant_id uuid NOT NULL REFERENCES tenants(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, active boolean NOT NULL DEFAULT true,
 confirmation text NOT NULL CHECK(confirmation IN ('auto','manual')),
 payment_mode text NOT NULL CHECK(payment_mode IN ('onsite','deposit','prepaid')),
 duration_min integer NOT NULL CHECK(duration_min>0), duration_max integer NOT NULL CHECK(duration_max>=duration_min),
 duration_step integer NOT NULL CHECK(duration_step>0), buffer_before integer NOT NULL DEFAULT 0 CHECK(buffer_before>=0),
 buffer_after integer NOT NULL DEFAULT 0 CHECK(buffer_after>=0),
 min_participants integer NOT NULL DEFAULT 1 CHECK(min_participants>0),
 max_participants integer NOT NULL DEFAULT 1 CHECK(max_participants>=min_participants),
 price bigint NOT NULL CHECK(price>=0),
 config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(config)='object'),
 PRIMARY KEY(tenant_id,id)
);
CREATE TABLE resources (
 tenant_id uuid NOT NULL REFERENCES tenants(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, kind text NOT NULL CHECK(kind IN ('exclusive','shared')),
 capacity integer NOT NULL CHECK(capacity>0), active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(tenant_id,id), CHECK(kind='shared' OR capacity=1)
);
CREATE TABLE service_resources (
 tenant_id uuid NOT NULL, service_id uuid NOT NULL, resource_id uuid NOT NULL,
 group_key text NOT NULL, selection text NOT NULL CHECK(selection IN ('manual','auto','either')),
 PRIMARY KEY(tenant_id,service_id,resource_id),
 FOREIGN KEY(tenant_id,service_id) REFERENCES services(tenant_id,id),
 FOREIGN KEY(tenant_id,resource_id) REFERENCES resources(tenant_id,id)
);
CREATE TABLE service_sessions (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 service_id uuid NOT NULL, resource_id uuid NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 capacity integer NOT NULL CHECK(capacity>0), active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(tenant_id,id), CHECK(ends_at>starts_at),
 FOREIGN KEY(tenant_id,service_id) REFERENCES services(tenant_id,id),
 FOREIGN KEY(tenant_id,resource_id) REFERENCES resources(tenant_id,id)
);
CREATE TABLE blocks (
 tenant_id uuid NOT NULL REFERENCES tenants(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 resource_id uuid, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 reason text NOT NULL CHECK(length(reason)>0),
 PRIMARY KEY(tenant_id,id), CHECK(ends_at>starts_at),
 FOREIGN KEY(tenant_id,resource_id) REFERENCES resources(tenant_id,id)
);
CREATE TABLE payment_methods (
 tenant_id uuid NOT NULL REFERENCES tenants(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('bank','qris')), label text NOT NULL, details jsonb NOT NULL,
 active boolean NOT NULL DEFAULT true, PRIMARY KEY(tenant_id,id)
);
CREATE TABLE bookings (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), service_id uuid NOT NULL,
 status text NOT NULL CHECK(status IN ('held','proof_pending','approval_pending','correction','confirmed','checked_in','completed','cancelled','rejected','expired','no_show')),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at), hold_until timestamptz,
 participants integer NOT NULL CHECK(participants>0), total bigint NOT NULL CHECK(total>=0),
 upfront bigint NOT NULL CHECK(upfront>=0 AND upfront<=total), snapshot jsonb NOT NULL,
 customer_name text NOT NULL, phone text NOT NULL, answers jsonb NOT NULL DEFAULT '{}',
 source text NOT NULL CHECK(source IN ('public','manual')), operator_id uuid,
 private_token_hash text NOT NULL UNIQUE, checkin_token_hash text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,id), FOREIGN KEY(tenant_id,service_id) REFERENCES services(tenant_id,id),
 FOREIGN KEY(tenant_id,operator_id) REFERENCES accounts(tenant_id,id),
 CHECK((source='manual')=(operator_id IS NOT NULL))
);
CREATE INDEX booking_calendar ON bookings(tenant_id,starts_at,ends_at);
CREATE INDEX booking_customer ON bookings(tenant_id,phone,created_at);
CREATE TABLE reschedules (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 total bigint NOT NULL CHECK(total>=0), hold_until timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','approved','rejected','expired')),
 snapshot jsonb NOT NULL, PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 UNIQUE(tenant_id,id,booking_id)
);
CREATE UNIQUE INDEX pending_reschedule ON reschedules(tenant_id,booking_id) WHERE state='pending';
CREATE TABLE allocations (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 booking_id uuid NOT NULL, resource_id uuid NOT NULL, session_id uuid, reschedule_id uuid,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 quantity integer NOT NULL CHECK(quantity>0), active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 FOREIGN KEY(tenant_id,resource_id) REFERENCES resources(tenant_id,id),
 FOREIGN KEY(tenant_id,session_id) REFERENCES service_sessions(tenant_id,id),
 FOREIGN KEY(tenant_id,reschedule_id,booking_id) REFERENCES reschedules(tenant_id,id,booking_id)
);
CREATE INDEX active_allocations ON allocations(tenant_id,resource_id,starts_at,ends_at) WHERE active;
CREATE TABLE payment_proofs (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
 object_key text NOT NULL UNIQUE, amount bigint NOT NULL CHECK(amount>0),
 status text NOT NULL CHECK(status IN ('pending_scan','pending','accepted','rejected')),
 reason text, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,id), FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 UNIQUE(tenant_id,id,booking_id)
);
CREATE TABLE ledger (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('receipt','refund')), amount bigint NOT NULL CHECK(amount>0),
 method text NOT NULL, proof_id uuid, reference text NOT NULL, operator_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,reference), UNIQUE(tenant_id,proof_id),
 FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 FOREIGN KEY(tenant_id,operator_id) REFERENCES accounts(tenant_id,id),
 FOREIGN KEY(tenant_id,proof_id,booking_id) REFERENCES payment_proofs(tenant_id,id,booking_id)
);
CREATE TABLE refund_obligations (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
 amount bigint NOT NULL CHECK(amount>0), state text NOT NULL CHECK(state IN ('due','paid')),
 reason text NOT NULL, ledger_id uuid,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,ledger_id),
 FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 FOREIGN KEY(tenant_id,ledger_id) REFERENCES ledger(tenant_id,id)
);
CREATE TABLE audit_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant_id uuid REFERENCES tenants(id),
 actor_id uuid REFERENCES accounts(id), action text NOT NULL, entity_id uuid,
 detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE idempotency (
 tenant_id uuid NOT NULL REFERENCES tenants(id), action text NOT NULL, key text NOT NULL,
 request_hash text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,action,key)
);
CREATE FUNCTION prevent_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append-only history'; END $$;
CREATE TRIGGER immutable_ledger BEFORE UPDATE OR DELETE ON ledger FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();
