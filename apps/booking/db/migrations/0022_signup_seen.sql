-- Generated from packages/shared-smtp/signup-seen-schema.sql; do not edit an applied migration.
BEGIN;
CREATE TABLE signup_seen_emails (
 email_hash text PRIMARY KEY CHECK(email_hash ~ '^[0-9a-f]{64}$')
);
REVOKE ALL ON signup_seen_emails FROM PUBLIC;
ALTER TABLE signup_seen_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE signup_seen_emails FORCE ROW LEVEL SECURITY;
CREATE POLICY signup_seen_control ON signup_seen_emails FOR SELECT TO booking_control USING(true);
CREATE POLICY signup_seen_migrator ON signup_seen_emails TO booking_migrator USING(true) WITH CHECK(true);
GRANT SELECT ON signup_seen_emails TO booking_control;

CREATE FUNCTION signup_email_identity(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $identity$
 SELECT encode(sha256(convert_to('signup-trial','UTF8')||decode('00','hex')
   ||convert_to('booking','UTF8')||decode('00','hex')||convert_to(lower(btrim(value)),'UTF8')),'hex')
$identity$;
REVOKE ALL ON FUNCTION signup_email_identity(text) FROM PUBLIC;

CREATE FUNCTION signup_record_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $identity$
BEGIN
 INSERT INTO signup_seen_emails(email_hash) VALUES(signup_email_identity(NEW.username))
 ON CONFLICT(email_hash) DO NOTHING;
 RETURN NEW;
END
$identity$;
REVOKE ALL ON FUNCTION signup_record_email() FROM PUBLIC;
CREATE TRIGGER signup_email_history AFTER INSERT OR UPDATE OF username ON accounts
FOR EACH ROW EXECUTE FUNCTION signup_record_email();

INSERT INTO signup_seen_emails(email_hash)
 SELECT DISTINCT signup_email_identity(username) FROM accounts
 ON CONFLICT(email_hash) DO NOTHING;
CREATE POLICY signup_trials_seen_backfill ON signup_trials FOR SELECT TO booking_migrator USING(true);
INSERT INTO signup_seen_emails(email_hash)
 SELECT email_hash FROM signup_trials ON CONFLICT(email_hash) DO NOTHING;
DROP POLICY signup_trials_seen_backfill ON signup_trials;
COMMIT;
