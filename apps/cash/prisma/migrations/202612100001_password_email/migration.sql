BEGIN;

CREATE TABLE customer_password_tokens (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    purpose text NOT NULL CHECK (purpose IN ('setup', 'reset')),
    issued_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > issued_at),
    consumed_at timestamptz,
    revoked_at timestamptz,
    CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);

CREATE UNIQUE INDEX customer_password_tokens_active_account
    ON customer_password_tokens (account_id) WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE INDEX customer_password_tokens_account_history ON customer_password_tokens (account_id, issued_at DESC);
CREATE INDEX customer_password_tokens_expiry ON customer_password_tokens (expires_at);

CREATE TABLE customer_password_outbox (
    id uuid PRIMARY KEY REFERENCES customer_password_tokens (id) ON DELETE CASCADE,
    payload text,
    status text NOT NULL CHECK (status IN ('queued', 'processing', 'accepted', 'failed', 'expired')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
    attempt_at timestamptz NOT NULL,
    lease_until timestamptz,
    claim_id uuid,
    updated_at timestamptz NOT NULL,
    CHECK ((status IN ('queued', 'processing')) = (payload IS NOT NULL)),
    CHECK ((status = 'processing') = (lease_until IS NOT NULL AND claim_id IS NOT NULL))
);

CREATE INDEX customer_password_outbox_queued ON customer_password_outbox (attempt_at, id) WHERE status = 'queued';
CREATE INDEX customer_password_outbox_leases ON customer_password_outbox (lease_until, id) WHERE status = 'processing';

CREATE TABLE customer_password_rate_limits (
    key text PRIMARY KEY CHECK (key ~ '^[0-9a-f]{64}$'),
    hits integer NOT NULL CHECK (hits > 0),
    expires_at timestamptz NOT NULL
);

CREATE INDEX customer_password_rate_limits_expiry ON customer_password_rate_limits (expires_at);

REVOKE ALL ON customer_password_tokens FROM PUBLIC;
ALTER TABLE customer_password_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_password_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY cash_control_access ON customer_password_tokens TO cash_control USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON customer_password_tokens TO cash_control;
REVOKE ALL ON customer_password_outbox FROM PUBLIC;
ALTER TABLE customer_password_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_password_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY cash_control_access ON customer_password_outbox TO cash_control USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON customer_password_outbox TO cash_control;
REVOKE ALL ON customer_password_rate_limits FROM PUBLIC;
ALTER TABLE customer_password_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_password_rate_limits FORCE ROW LEVEL SECURITY;
CREATE POLICY cash_control_access ON customer_password_rate_limits TO cash_control USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON customer_password_rate_limits TO cash_control;

COMMIT;
