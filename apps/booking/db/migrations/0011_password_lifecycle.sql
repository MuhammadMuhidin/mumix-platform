ALTER TABLE accounts ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN temporary_password_expires_at timestamptz;
ALTER TABLE accounts ADD CONSTRAINT accounts_temporary_password_state CHECK (must_change_password = (temporary_password_expires_at IS NOT NULL));
