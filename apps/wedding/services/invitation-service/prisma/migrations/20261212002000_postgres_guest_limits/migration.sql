BEGIN;

CREATE TABLE wedding_guest_windows (
  key text PRIMARY KEY CHECK (key ~ '^[0-9a-f]{64}$'),
  attempts timestamptz[] NOT NULL CHECK (cardinality(attempts) BETWEEN 1 AND 5),
  expires_at timestamptz NOT NULL
);
CREATE INDEX wedding_guest_windows_expiry ON wedding_guest_windows(expires_at);
REVOKE ALL ON wedding_guest_windows FROM PUBLIC;

CREATE FUNCTION wedding_guest_allow(p_key text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $guest$
DECLARE
  at_time timestamptz;
  previous_attempts timestamptz[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('guest:' || p_key, 0));
  at_time := clock_timestamp();
  SELECT coalesce(array_agg(t),ARRAY[]::timestamptz[]) INTO previous_attempts
    FROM wedding_guest_windows w CROSS JOIN LATERAL unnest(w.attempts) AS times(t)
    WHERE w.key=p_key AND t>at_time-interval '60 seconds';
  IF cardinality(previous_attempts)>=5 THEN RETURN false; END IF;
  INSERT INTO wedding_guest_windows(key,attempts,expires_at)
    VALUES(p_key,array_append(previous_attempts,at_time),at_time+interval '60 seconds')
    ON CONFLICT(key) DO UPDATE SET attempts=excluded.attempts,expires_at=excluded.expires_at;
  RETURN true;
END;
$guest$;
REVOKE ALL ON FUNCTION wedding_guest_allow(text) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='invitation_runtime') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON wedding_guest_windows TO invitation_runtime;
    GRANT EXECUTE ON FUNCTION wedding_guest_allow(text) TO invitation_runtime;
  END IF;
END;
$grants$;
COMMIT;
