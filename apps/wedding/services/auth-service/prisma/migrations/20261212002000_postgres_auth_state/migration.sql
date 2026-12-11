BEGIN;

-- Store only token digests. Account version remains the authorization boundary.
CREATE TABLE wedding_auth_sessions (
  namespace text NOT NULL,
  token_hash text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (namespace, token_hash)
);
CREATE INDEX wedding_auth_sessions_expiry ON wedding_auth_sessions(expires_at);
CREATE INDEX wedding_auth_sessions_user ON wedding_auth_sessions(user_id);

-- A sliding window contains at most 100 timestamps, not an unbounded event log.
CREATE TABLE wedding_auth_login_windows (
  namespace text NOT NULL,
  key text NOT NULL CHECK (key ~ '^[0-9a-f]{64}$'),
  attempts timestamptz[] NOT NULL CHECK (cardinality(attempts) BETWEEN 1 AND 100),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (namespace, key)
);
CREATE INDEX wedding_auth_login_windows_expiry ON wedding_auth_login_windows(expires_at);
REVOKE ALL ON wedding_auth_sessions, wedding_auth_login_windows FROM PUBLIC;

CREATE FUNCTION wedding_auth_allow_login(p_namespace text, p_ip text, p_account text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $auth$
DECLARE
  ip_lock bigint := hashtextextended(p_namespace || ':ip:' || p_ip, 0);
  account_lock bigint := hashtextextended(p_namespace || ':account:' || p_account, 0);
  at_time timestamptz;
  cutoff timestamptz;
  ip_attempts timestamptz[];
  account_attempts timestamptz[];
BEGIN
  IF p_ip = p_account THEN RAISE EXCEPTION 'Invalid login keys'; END IF;
  -- Consistent ordering serializes concurrent requests sharing either identity.
  PERFORM pg_advisory_xact_lock(least(ip_lock, account_lock));
  PERFORM pg_advisory_xact_lock(greatest(ip_lock, account_lock));
  at_time := clock_timestamp();
  cutoff := at_time - interval '60 seconds';
  SELECT coalesce(array_agg(t), ARRAY[]::timestamptz[]) INTO ip_attempts
    FROM wedding_auth_login_windows w CROSS JOIN LATERAL unnest(w.attempts) AS times(t)
    WHERE w.namespace=p_namespace AND w.key=p_ip AND t>cutoff;
  SELECT coalesce(array_agg(t), ARRAY[]::timestamptz[]) INTO account_attempts
    FROM wedding_auth_login_windows w CROSS JOIN LATERAL unnest(w.attempts) AS times(t)
    WHERE w.namespace=p_namespace AND w.key=p_account AND t>cutoff;
  IF cardinality(ip_attempts)>=100 OR cardinality(account_attempts)>=10 THEN RETURN false; END IF;
  INSERT INTO wedding_auth_login_windows(namespace,key,attempts,expires_at)
    VALUES (p_namespace,p_ip,array_append(ip_attempts,at_time),at_time+interval '60 seconds'),
           (p_namespace,p_account,array_append(account_attempts,at_time),at_time+interval '60 seconds')
    ON CONFLICT(namespace,key) DO UPDATE
    SET attempts=excluded.attempts, expires_at=excluded.expires_at;
  RETURN true;
END;
$auth$;
REVOKE ALL ON FUNCTION wedding_auth_allow_login(text,text,text) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='auth_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON wedding_auth_sessions,wedding_auth_login_windows TO auth_runtime;
    GRANT EXECUTE ON FUNCTION wedding_auth_allow_login(text,text,text) TO auth_runtime;
  END IF;
END;
$grants$;
COMMIT;
