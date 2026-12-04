BEGIN;

-- Lock the session until the caller commits without granting UPDATE on session data.
CREATE FUNCTION lock_order_session(p_hash text, p_account uuid)
RETURNS TABLE(totp_verified boolean)
LANGUAGE sql VOLATILE STRICT SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT s.totp_verified
 FROM public.sessions s
 WHERE s.token_hash=p_hash AND s.account_id=p_account AND s.expires_at>clock_timestamp()
 FOR SHARE OF s
$$;

REVOKE ALL ON FUNCTION lock_order_session(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_order_session(text,uuid) TO order_control;

COMMIT;
