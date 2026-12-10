BEGIN;
CREATE TABLE customer_email_change_notices (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    payload text,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','accepted','failed','expired')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
    attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    lease_until timestamptz,
    claim_id uuid,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '24 hours'),
    CHECK ((status IN ('queued','processing')) = (payload IS NOT NULL)),
    CHECK ((status = 'processing') = (lease_until IS NOT NULL AND claim_id IS NOT NULL))
);
CREATE INDEX customer_email_change_notices_pending ON customer_email_change_notices (attempt_at,id) WHERE status IN ('queued','processing');
REVOKE ALL ON customer_email_change_notices FROM PUBLIC;
ALTER TABLE customer_email_change_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_email_change_notices FORCE ROW LEVEL SECURITY;
CREATE POLICY order_control_access ON customer_email_change_notices TO order_control USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON customer_email_change_notices TO order_control;
COMMIT;
