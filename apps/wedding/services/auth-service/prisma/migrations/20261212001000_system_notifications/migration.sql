BEGIN;

CREATE TABLE notification_outbox (
 key text PRIMARY KEY CHECK (key ~ '^[0-9a-f]{64}$'),
 kind text NOT NULL CHECK (kind IN ('account.password-updated','account.email-confirmed','account.deactivated','account.reactivated','invitation.assigned','invitation.published','invitation.reminder-7','invitation.reminder-1','invitation.expired')),
 scope text NOT NULL CHECK(scope IN ('account','tenant')),
 scope_id uuid NOT NULL,
 subject_id uuid,
 deadline timestamptz,
 priority integer NOT NULL CHECK(priority IN (0,10,20)),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','accepted','failed','expired')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),
 attempt_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 lease_until timestamptz,
 claim_id uuid,
 last_attempt_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((status='processing')=(lease_until IS NOT NULL AND claim_id IS NOT NULL)),
 CHECK (valid_until>attempt_at OR status<>'queued' OR attempts>0)
);
CREATE INDEX notification_pending ON notification_outbox(priority,attempt_at,key) WHERE status IN ('queued','processing');
CREATE INDEX notification_leases ON notification_outbox(lease_until) WHERE status='processing';
CREATE INDEX notification_retention ON notification_outbox(updated_at) WHERE status IN ('accepted','failed','expired');
CREATE INDEX notification_budget ON notification_outbox(last_attempt_at) WHERE last_attempt_at IS NOT NULL;
REVOKE ALL ON notification_outbox FROM PUBLIC;


CREATE FUNCTION enqueue_system_notification(p_kind text,p_scope text,p_id uuid,p_occurrence text,p_deadline timestamptz DEFAULT NULL,
 p_at timestamptz DEFAULT clock_timestamp(),p_until timestamptz DEFAULT NULL) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
BEGIN
 IF p_id IS NULL OR p_at IS NULL OR p_occurrence IS NULL OR (p_until IS NOT NULL AND p_until<=p_at) THEN RETURN; END IF;
 INSERT INTO notification_outbox(key,kind,scope,scope_id,deadline,priority,attempt_at,valid_until)
 VALUES(encode(sha256(convert_to(concat_ws('|','wedding',p_kind,p_scope,p_id::text,p_occurrence),'UTF8')),'hex'),
 p_kind,p_scope,p_id,p_deadline,CASE WHEN p_kind LIKE 'account.%' THEN 0 WHEN p_kind LIKE '%.reminder-%' THEN 20 ELSE 10 END,
 p_at,coalesce(p_until,p_at+interval '24 hours')) ON CONFLICT(key) DO NOTHING;
END;
$notification$;
REVOKE ALL ON FUNCTION enqueue_system_notification(text,text,uuid,text,timestamptz,timestamptz,timestamptz) FROM PUBLIC;


CREATE FUNCTION capture_account_notification() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
DECLARE occurrence text:=gen_random_uuid()::text;
BEGIN
 IF NOT (NEW.role='CUSTOMER') THEN RETURN NEW; END IF;
 IF NEW.password_updated_at IS DISTINCT FROM OLD.password_updated_at AND NEW.password_updated_at IS NOT NULL THEN
  PERFORM enqueue_system_notification('account.password-updated','account',NEW.id,occurrence);
 END IF;
 IF NEW.email IS DISTINCT FROM OLD.email AND NEW.email_verified_at IS NOT NULL AND NEW.email_verified_at IS DISTINCT FROM OLD.email_verified_at THEN
  PERFORM enqueue_system_notification('account.email-confirmed','account',NEW.id,occurrence);
 END IF;
 IF (OLD."deletedAt" IS NULL) IS DISTINCT FROM (NEW."deletedAt" IS NULL) THEN
 PERFORM enqueue_system_notification(CASE WHEN NEW."deletedAt" IS NULL THEN 'account.reactivated' ELSE 'account.deactivated' END,'account',NEW.id,occurrence);
 END IF;
 RETURN NEW;
END;
$notification$;
REVOKE ALL ON FUNCTION capture_account_notification() FROM PUBLIC;
CREATE TRIGGER system_account_notification AFTER UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION capture_account_notification();

CREATE VIEW notification_recipients WITH (security_invoker=true) AS
 SELECT id account_id,NULL::uuid tenant_id,email,("deletedAt" IS NULL) enabled,NULL::timestamptz deadline,'pending'::text subscription_state
 FROM "User" WHERE role='CUSTOMER';
REVOKE ALL ON notification_recipients FROM PUBLIC;
CREATE TABLE notification_send_budget (
 day date PRIMARY KEY,
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 60)
);
REVOKE ALL ON notification_send_budget FROM PUBLIC;
DO $grants$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='auth_runtime') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON notification_outbox,notification_send_budget TO auth_runtime;
  GRANT SELECT ON notification_recipients TO auth_runtime;
  GRANT EXECUTE ON FUNCTION enqueue_system_notification(text,text,uuid,text,timestamptz,timestamptz,timestamptz) TO auth_runtime;
  
 END IF;
END;
$grants$;
COMMIT;
