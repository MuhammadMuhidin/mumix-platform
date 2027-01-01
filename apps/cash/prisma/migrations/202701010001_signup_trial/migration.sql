BEGIN;

CREATE TABLE signup_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO signup_settings(singleton,enabled) VALUES(true,false);

CREATE TABLE signup_requests (
 email_hash text PRIMARY KEY CHECK(email_hash ~ '^[0-9a-f]{64}$'),
 code_hash text NOT NULL CHECK(code_hash ~ '^[0-9a-f]{64}$'),
 attempts integer NOT NULL CHECK(attempts BETWEEN 0 AND 5),
 expires_at timestamptz NOT NULL
);
CREATE INDEX signup_requests_expiry ON signup_requests(expires_at);

CREATE TABLE signup_trials (
 email_hash text PRIMARY KEY CHECK(email_hash ~ '^[0-9a-f]{64}$'),
 tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ends_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '30 days'),
 CHECK(ends_at>started_at)
);

CREATE TABLE signup_limits (
 key text PRIMARY KEY CHECK(key ~ '^[0-9a-f]{64}$'),
 hits integer NOT NULL CHECK(hits>0),
 expires_at timestamptz NOT NULL
);
CREATE INDEX signup_limits_expiry ON signup_limits(expires_at);

CREATE TABLE signup_outbox (
 id uuid PRIMARY KEY,
 email_hash text NOT NULL CHECK(email_hash ~ '^[0-9a-f]{64}$'),
 payload text,
 status text NOT NULL CHECK(status IN ('queued','processing','accepted','failed','expired')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),
 attempt_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 lease_until timestamptz,
 claim_id uuid,
 updated_at timestamptz NOT NULL,
 CHECK((status IN ('queued','processing'))=(payload IS NOT NULL)),
 CHECK((status='processing')=(lease_until IS NOT NULL AND claim_id IS NOT NULL))
);
CREATE INDEX signup_outbox_due ON signup_outbox(attempt_at,id) WHERE status IN ('queued','processing');
CREATE INDEX signup_outbox_email ON signup_outbox(email_hash) WHERE status IN ('queued','processing');

CREATE TABLE signup_send_budget (
 day date PRIMARY KEY,
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 50)
);

DO $policies$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['signup_settings','signup_requests','signup_trials','signup_limits','signup_outbox','signup_send_budget'] LOOP
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',tbl);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY signup_control ON %I TO cash_control USING(true) WITH CHECK(true)',tbl);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO cash_control',tbl);
 END LOOP;
END $policies$;

INSERT INTO plans(id,name,days,price,available)
VALUES('cafe0000-0000-4000-8000-000000000030','Uji coba pendaftaran internal',30,0,false);

COMMIT;
