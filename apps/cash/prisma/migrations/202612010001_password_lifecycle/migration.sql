BEGIN;
ALTER TABLE accounts ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN temporary_password_expires_at timestamptz;
ALTER TABLE accounts ADD CONSTRAINT cash_temporary_password_state CHECK (must_change_password = (temporary_password_expires_at IS NOT NULL));
GRANT UPDATE(must_change_password,temporary_password_expires_at) ON accounts TO cash_control;
-- The restricted session can only be resolved by the control role. Tenant APIs continue to use principal.
CREATE FUNCTION password_principal(h text) RETURNS TABLE(user_id uuid,role text,tenant_id uuid,must_change_password boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE uid uuid; r text; required_change boolean;
BEGIN
 SELECT s.user_id INTO uid FROM sessions s WHERE s.token_hash=h;
 IF uid IS NULL THEN RETURN; END IF;
 SELECT a.role::text,a.must_change_password INTO r,required_change FROM accounts a
 WHERE a.id=uid AND a.status='ACTIVE' AND (NOT a.must_change_password OR a.temporary_password_expires_at>clock_timestamp()) FOR SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE sessions s SET last_seen=clock_timestamp() WHERE s.token_hash=h AND s.revoked_at IS NULL
 AND s.last_seen > clock_timestamp()-interval '30 minutes' AND s.expires_at > clock_timestamp();
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT uid,r,t.id,required_change FROM (SELECT 1) dummy LEFT JOIN tenants t ON t.owner_id=uid;
END $$;
REVOKE ALL ON FUNCTION password_principal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION password_principal(text) TO cash_control;
CREATE OR REPLACE FUNCTION principal(h text) RETURNS TABLE(user_id uuid,role text,tenant_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.user_id,p.role,p.tenant_id FROM password_principal(h) p WHERE NOT p.must_change_password
$$;
COMMIT;
