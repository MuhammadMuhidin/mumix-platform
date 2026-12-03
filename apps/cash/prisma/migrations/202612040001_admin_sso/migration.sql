BEGIN;
CREATE TABLE admin_sso_bindings (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE RESTRICT,
 issuer text NOT NULL CHECK(issuer='https://auth.mumix.biz.id/realms/mumix-admin'),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 255),
 UNIQUE(issuer,subject)
);
REVOKE ALL ON admin_sso_bindings FROM PUBLIC;
GRANT SELECT ON admin_sso_bindings TO cash_control;
ALTER TABLE sessions ADD COLUMN sso_sid text, ADD COLUMN sso_issuer text, ADD COLUMN sso_subject text;
ALTER TABLE sessions ADD CONSTRAINT cash_sso_session_shape CHECK (
 (sso_sid IS NULL AND sso_issuer IS NULL AND sso_subject IS NULL)
 OR (sso_sid IS NOT NULL AND sso_issuer IS NOT NULL AND sso_subject IS NOT NULL));
CREATE INDEX cash_sso_sid ON sessions(sso_sid) WHERE sso_sid IS NOT NULL;
CREATE TABLE admin_sso_revocations(sid text PRIMARY KEY,expires_at timestamptz NOT NULL);
REVOKE ALL ON admin_sso_revocations FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON admin_sso_revocations TO cash_control;
CREATE OR REPLACE FUNCTION password_principal(h text) RETURNS TABLE(user_id uuid,role text,tenant_id uuid,must_change_password boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE uid uuid; r text; required_change boolean;
BEGIN
 SELECT s.user_id INTO uid FROM sessions s WHERE s.token_hash=h;
 IF uid IS NULL THEN RETURN; END IF;
 SELECT a.role::text,a.must_change_password INTO r,required_change FROM accounts a
 WHERE a.id=uid AND a.status='ACTIVE' AND (NOT a.must_change_password OR a.temporary_password_expires_at>clock_timestamp()) FOR SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE sessions s SET last_seen=clock_timestamp() WHERE s.token_hash=h AND s.revoked_at IS NULL
 AND s.last_seen > clock_timestamp()-interval '30 minutes' AND s.expires_at > clock_timestamp()
 AND (r<>'ADMIN' OR (s.sso_sid IS NULL AND NOT EXISTS(SELECT 1 FROM admin_sso_bindings b WHERE b.account_id=uid)) OR (s.sso_sid IS NOT NULL AND EXISTS(SELECT 1 FROM admin_sso_bindings b WHERE b.account_id=uid AND b.issuer=s.sso_issuer AND b.subject=s.sso_subject)));
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT uid,r,t.id,required_change FROM (SELECT 1) dummy LEFT JOIN tenants t ON t.owner_id=uid;
END $$;
REVOKE ALL ON FUNCTION password_principal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION password_principal(text) TO cash_control;
CREATE OR REPLACE FUNCTION principal(h text) RETURNS TABLE(user_id uuid,role text,tenant_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.user_id,p.role,p.tenant_id FROM password_principal(h) p WHERE NOT p.must_change_password
$$;
CREATE FUNCTION admin_sso_session(p_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM sessions WHERE token_hash=p_hash AND sso_sid IS NOT NULL AND revoked_at IS NULL AND expires_at>now())
$$;
REVOKE ALL ON FUNCTION admin_sso_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_sso_session(text) TO cash_control,cash_tenant;
COMMIT;
