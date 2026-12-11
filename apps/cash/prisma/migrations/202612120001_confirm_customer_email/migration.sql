BEGIN;
ALTER TABLE accounts ADD COLUMN email_verified_at timestamptz, ADD COLUMN password_updated_at timestamptz;
ALTER TABLE customer_password_tokens
    ADD COLUMN previous_identity text,
    ADD COLUMN target_email text,
    DROP CONSTRAINT customer_password_tokens_purpose_check,
    ADD CHECK (purpose IN ('setup', 'reset', 'email-change')),
    ADD CHECK ((purpose = 'email-change') = (previous_identity IS NOT NULL AND target_email IS NOT NULL));

DROP INDEX customer_password_tokens_active_account;
CREATE UNIQUE INDEX customer_password_tokens_active_account
    ON customer_password_tokens (account_id)
    WHERE consumed_at IS NULL AND revoked_at IS NULL AND purpose <> 'email-change';
CREATE UNIQUE INDEX customer_email_change_active_account
    ON customer_password_tokens (account_id)
    WHERE consumed_at IS NULL AND revoked_at IS NULL AND purpose = 'email-change';
CREATE INDEX customer_email_change_target
    ON customer_password_tokens (target_email, expires_at)
    WHERE consumed_at IS NULL AND revoked_at IS NULL AND purpose = 'email-change';
GRANT UPDATE(email_verified_at, password_updated_at) ON accounts TO cash_control;
COMMIT;
