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
REVOKE ALL ON admin_totp,admin_totp_challenges FROM PUBLIC,order_tenant;
GRANT SELECT,INSERT,UPDATE,DELETE ON admin_totp,admin_totp_challenges TO order_control;
ALTER TABLE sessions ADD COLUMN totp_verified boolean NOT NULL DEFAULT false;
CREATE FUNCTION order_require_totp_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $totp$
BEGIN
 PERFORM 1 FROM public.accounts WHERE id=NEW.account_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.admin_totp WHERE account_id=NEW.account_id AND active_secret IS NOT NULL) AND NOT NEW.totp_verified THEN
  RAISE EXCEPTION 'Admin second factor required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$totp$;
REVOKE ALL ON FUNCTION order_require_totp_session() FROM PUBLIC;
CREATE TRIGGER order_totp_session_guard BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION order_require_totp_session();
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
 AND (s.totp_verified OR NOT EXISTS(SELECT 1 FROM admin_totp f WHERE f.account_id=a.id AND f.active_secret IS NOT NULL))
$$;
COMMIT;
