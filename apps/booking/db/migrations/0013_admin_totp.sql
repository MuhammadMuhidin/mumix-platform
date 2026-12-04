-- Optional admin-only second factor. Existing accounts remain disabled.
CREATE TABLE admin_totp (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 active_secret text,
 last_counter bigint NOT NULL DEFAULT -1 CHECK(last_counter>=-1),
 recovery_hashes text[] NOT NULL DEFAULT '{}' CHECK(cardinality(recovery_hashes)<=10),
 pending_secret text,
 pending_expires_at timestamptz,
 pending_session_hash text,
 pending_id_hash text,
 CHECK((pending_secret IS NULL)=(pending_expires_at IS NULL)),
 CHECK((pending_secret IS NULL)=(pending_session_hash IS NULL)),
 CHECK((pending_secret IS NULL)=(pending_id_hash IS NULL)),
 CHECK(active_secret IS NOT NULL OR (last_counter=-1 AND cardinality(recovery_hashes)=0)),
 CHECK(active_secret IS NULL OR pending_secret IS NULL)
);
CREATE TABLE admin_totp_challenges (
 account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 token_hash text NOT NULL UNIQUE,
 credential_hash text NOT NULL,
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5)
);
ALTER TABLE sessions ADD COLUMN totp_verified boolean NOT NULL DEFAULT false;
-- A rollback to an older runtime must fail closed for newly issued admin sessions.
CREATE FUNCTION booking_require_totp_session() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $booking$
BEGIN
 PERFORM 1 FROM public.accounts WHERE id=NEW.account_id FOR UPDATE;
 IF EXISTS (SELECT 1 FROM public.admin_totp WHERE account_id=NEW.account_id AND active_secret IS NOT NULL)
    AND NOT NEW.totp_verified THEN
   RAISE EXCEPTION 'Admin second factor required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$booking$;
CREATE TRIGGER booking_totp_session_guard BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION booking_require_totp_session();
