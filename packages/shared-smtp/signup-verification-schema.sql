-- Generated from packages/shared-smtp/signup-verification-schema.sql; do not edit an applied migration.
CREATE TABLE signup_verifications (
 email_hash text PRIMARY KEY CHECK(email_hash ~ '^[0-9a-f]{64}$'),
 proof_hash text NOT NULL UNIQUE CHECK(proof_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL
);
CREATE INDEX signup_verifications_expiry ON signup_verifications(expires_at);
REVOKE ALL ON signup_verifications FROM PUBLIC;
ALTER TABLE signup_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE signup_verifications FORCE ROW LEVEL SECURITY;
CREATE POLICY signup_verification_control ON signup_verifications TO __CONTROL_ROLE__ USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE,DELETE ON signup_verifications TO __CONTROL_ROLE__;
