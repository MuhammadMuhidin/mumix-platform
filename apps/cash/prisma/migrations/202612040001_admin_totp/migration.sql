BEGIN;
CREATE TABLE admin_totp (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 active_secret text,
 last_counter bigint NOT NULL DEFAULT -1 CHECK(last_counter>=-1),
 recovery_hashes text[] NOT NULL DEFAULT '{}' CHECK(cardinality(recovery_hashes)<=10),
 pending_secret text,pending_expires_at timestamptz,pending_session_hash text,pending_id_hash text,
 CHECK((pending_secret IS NULL)=(pending_expires_at IS NULL)),
 CHECK((pending_secret IS NULL)=(pending_session_hash IS NULL)),
 CHECK((pending_secret IS NULL)=(pending_id_hash IS NULL)),
 CHECK(active_secret IS NOT NULL OR (last_counter=-1 AND cardinality(recovery_hashes)=0)),
 CHECK(active_secret IS NULL OR pending_secret IS NULL)
);
CREATE TABLE admin_totp_challenges (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 token_hash text NOT NULL UNIQUE,credential_hash text NOT NULL,
 expires_at timestamptz NOT NULL,attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5)
);
REVOKE ALL ON admin_totp,admin_totp_challenges FROM PUBLIC,cash_tenant,cash_public;
GRANT SELECT,INSERT,UPDATE,DELETE ON admin_totp,admin_totp_challenges TO cash_control;
ALTER TABLE sessions ADD COLUMN totp_verified boolean NOT NULL DEFAULT false;
CREATE FUNCTION cash_require_totp_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $totp$
BEGIN
 PERFORM 1 FROM public.accounts WHERE id=NEW.user_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.admin_totp WHERE account_id=NEW.user_id AND active_secret IS NOT NULL) AND NOT NEW.totp_verified THEN
  RAISE EXCEPTION 'Admin second factor required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$totp$;
REVOKE ALL ON FUNCTION cash_require_totp_session() FROM PUBLIC;
CREATE TRIGGER cash_totp_session_guard BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION cash_require_totp_session();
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
 AND (s.totp_verified OR NOT EXISTS(SELECT 1 FROM admin_totp f WHERE f.account_id=uid AND f.active_secret IS NOT NULL));
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT uid,r,t.id,required_change FROM (SELECT 1) dummy LEFT JOIN tenants t ON t.owner_id=uid;
END $$;
COMMIT;
