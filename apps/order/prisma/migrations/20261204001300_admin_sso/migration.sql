BEGIN;
CREATE TABLE admin_sso_bindings (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE RESTRICT,
 issuer text NOT NULL CHECK(issuer='https://auth.mumix.biz.id/realms/mumix-admin'),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 255),
 UNIQUE(issuer,subject)
);
REVOKE ALL ON admin_sso_bindings FROM PUBLIC;
GRANT SELECT ON admin_sso_bindings TO order_control;
ALTER TABLE sessions ADD COLUMN sso_sid text, ADD COLUMN sso_issuer text, ADD COLUMN sso_subject text;
ALTER TABLE sessions ADD CONSTRAINT order_sso_session_shape CHECK (
 (sso_sid IS NULL AND sso_issuer IS NULL AND sso_subject IS NULL)
 OR (sso_sid IS NOT NULL AND sso_issuer IS NOT NULL AND sso_subject IS NOT NULL));
CREATE INDEX order_sso_sid ON sessions(sso_sid) WHERE sso_sid IS NOT NULL;
CREATE TABLE admin_sso_revocations(sid text PRIMARY KEY,expires_at timestamptz NOT NULL);
REVOKE ALL ON admin_sso_revocations FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON admin_sso_revocations TO order_control;
CREATE OR REPLACE FUNCTION principal(p_hash text)
RETURNS TABLE(account_id uuid,role account_role,tenant_id uuid,must_change_password boolean,entitled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT a.id,a.role,a.tenant_id,a.must_change_password,
  (a.role='ADMIN' OR (o.enabled AND o.subscription_end>now()))
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN outlets o ON o.id=a.tenant_id
 WHERE s.token_hash=p_hash AND s.expires_at>now() AND a.active
 AND (NOT a.must_change_password OR a.temporary_password_expires_at>now())
 AND (a.role<>'CASHIER' OR (o.enabled AND o.subscription_end>now()))
 AND (a.role='ADMIN' OR o.enabled)
 AND (a.role<>'ADMIN' OR (s.sso_sid IS NULL AND NOT EXISTS(SELECT 1 FROM admin_sso_bindings b WHERE b.account_id=a.id)) OR (s.sso_sid IS NOT NULL AND EXISTS(SELECT 1 FROM admin_sso_bindings b WHERE b.account_id=a.id AND b.issuer=s.sso_issuer AND b.subject=s.sso_subject)))
$$;
CREATE FUNCTION admin_sso_session(p_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM sessions WHERE token_hash=p_hash AND sso_sid IS NOT NULL AND expires_at>now())
$$;
REVOKE ALL ON FUNCTION admin_sso_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_sso_session(text) TO order_control,order_tenant;
COMMIT;
