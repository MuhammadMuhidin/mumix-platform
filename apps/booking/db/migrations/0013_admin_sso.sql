-- Binding is explicit operator-only; no customer may be mapped automatically.
CREATE TABLE admin_sso_bindings (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE RESTRICT,
 issuer text NOT NULL CHECK(issuer='https://auth.mumix.biz.id/realms/mumix-admin'),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 255),
 UNIQUE(issuer,subject)
);
REVOKE ALL ON admin_sso_bindings FROM booking_runtime;
GRANT SELECT ON admin_sso_bindings TO booking_runtime;
ALTER TABLE sessions ADD COLUMN sso_sid text, ADD COLUMN sso_issuer text, ADD COLUMN sso_subject text;
ALTER TABLE sessions ADD CONSTRAINT booking_sso_session_shape CHECK (
 (sso_sid IS NULL AND sso_issuer IS NULL AND sso_subject IS NULL)
 OR (sso_sid IS NOT NULL AND sso_issuer IS NOT NULL AND sso_subject IS NOT NULL));
CREATE INDEX booking_sso_sid ON sessions(sso_sid) WHERE sso_sid IS NOT NULL;
CREATE TABLE admin_sso_revocations(sid text PRIMARY KEY, expires_at timestamptz NOT NULL);
