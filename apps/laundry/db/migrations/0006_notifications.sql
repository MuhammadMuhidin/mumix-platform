CREATE TABLE notification_outbox (
 key text PRIMARY KEY CHECK (key ~ '^[0-9a-f]{64}$'),
 kind text NOT NULL CHECK (kind IN ('account.password-updated','account.email-confirmed','account.deactivated','account.reactivated','subscription.activated','subscription.renewed','subscription.reactivated','subscription.reminder-7','subscription.reminder-1','subscription.expired')),
 scope text NOT NULL CHECK(scope IN ('account','tenant')),
 scope_id uuid NOT NULL,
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
ALTER TABLE notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY notification_control ON notification_outbox TO laundry_control USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE,DELETE ON notification_outbox TO laundry_control;

CREATE FUNCTION enqueue_system_notification(p_kind text,p_scope text,p_id uuid,p_occurrence text,p_deadline timestamptz DEFAULT NULL,
 p_at timestamptz DEFAULT clock_timestamp(),p_until timestamptz DEFAULT NULL) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
BEGIN
 IF p_id IS NULL OR p_at IS NULL OR p_occurrence IS NULL OR (p_until IS NOT NULL AND p_until<=p_at) THEN RETURN; END IF;
 INSERT INTO notification_outbox(key,kind,scope,scope_id,deadline,priority,attempt_at,valid_until)
 VALUES(encode(sha256(convert_to(concat_ws('|','laundry',p_kind,p_scope,p_id::text,p_occurrence),'UTF8')),'hex'),
 p_kind,p_scope,p_id,p_deadline,CASE WHEN p_kind LIKE 'account.%' THEN 0 WHEN p_kind LIKE '%.reminder-%' THEN 20 ELSE 10 END,
 p_at,coalesce(p_until,p_at+interval '24 hours')) ON CONFLICT(key) DO NOTHING;
END;
$notification$;
REVOKE ALL ON FUNCTION enqueue_system_notification(text,text,uuid,text,timestamptz,timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enqueue_system_notification(text,text,uuid,text,timestamptz,timestamptz,timestamptz) TO laundry_control;

CREATE FUNCTION schedule_subscription_notifications(p_tenant uuid,p_end timestamptz) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
DECLARE d integer; reminder_at timestamptz; occurrence text;
BEGIN
 IF p_end IS NULL OR p_end<=clock_timestamp() THEN RETURN; END IF;
 occurrence:=extract(epoch FROM p_end)::text;
 FOREACH d IN ARRAY ARRAY[7,1] LOOP
  reminder_at:=((p_end AT TIME ZONE 'Asia/Jakarta')::date-d+time '08:00') AT TIME ZONE 'Asia/Jakarta';
  IF reminder_at>=clock_timestamp() AND reminder_at<p_end THEN
   PERFORM enqueue_system_notification('subscription.reminder-'||d,'tenant',p_tenant,occurrence,p_end,reminder_at,least(reminder_at+interval '16 hours',p_end));
  END IF;
 END LOOP;
 PERFORM enqueue_system_notification('subscription.expired','tenant',p_tenant,occurrence,p_end,p_end,p_end+interval '24 hours');
END;
$notification$;
REVOKE ALL ON FUNCTION schedule_subscription_notifications(uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION schedule_subscription_notifications(uuid,timestamptz) TO laundry_control;

CREATE FUNCTION capture_account_notification() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
DECLARE occurrence text:=gen_random_uuid()::text;
BEGIN
 IF NOT (NEW.role='OWNER') THEN RETURN NEW; END IF;
 IF NEW.password_updated_at IS DISTINCT FROM OLD.password_updated_at AND NEW.password_updated_at IS NOT NULL THEN
  PERFORM enqueue_system_notification('account.password-updated','account',NEW.id,occurrence);
 END IF;
 IF NEW.username IS DISTINCT FROM OLD.username AND NEW.email_verified_at IS NOT NULL AND NEW.email_verified_at IS DISTINCT FROM OLD.email_verified_at THEN
  PERFORM enqueue_system_notification('account.email-confirmed','account',NEW.id,occurrence);
 END IF;
 
 RETURN NEW;
END;
$notification$;
REVOKE ALL ON FUNCTION capture_account_notification() FROM PUBLIC;
CREATE TRIGGER system_account_notification AFTER UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION capture_account_notification();

CREATE FUNCTION capture_tenant_notification() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
DECLARE occurrence text:=gen_random_uuid()::text;
BEGIN
 IF (NEW.enabled) IS DISTINCT FROM (OLD.enabled) THEN
  PERFORM enqueue_system_notification(CASE WHEN NEW.enabled THEN 'account.reactivated' ELSE 'account.deactivated' END,'tenant',NEW.id,occurrence);
 END IF;
 IF NEW.subscription_end IS DISTINCT FROM OLD.subscription_end AND NEW.subscription_end>clock_timestamp() THEN
  PERFORM enqueue_system_notification(CASE WHEN OLD.subscription_end='epoch'::timestamptz THEN 'subscription.activated' WHEN OLD.subscription_end<=clock_timestamp() THEN 'subscription.reactivated' ELSE 'subscription.renewed' END,'tenant',NEW.id,occurrence,NEW.subscription_end);
  UPDATE notification_outbox SET status='expired',updated_at=clock_timestamp() WHERE scope='tenant' AND scope_id=NEW.id AND status='queued' AND kind IN ('subscription.reminder-7','subscription.reminder-1','subscription.expired') AND deadline IS DISTINCT FROM NEW.subscription_end;
  PERFORM schedule_subscription_notifications(NEW.id,NEW.subscription_end);
 END IF;
 RETURN NEW;
END;
$notification$;
REVOKE ALL ON FUNCTION capture_tenant_notification() FROM PUBLIC;
CREATE TRIGGER system_tenant_notification AFTER UPDATE ON outlets FOR EACH ROW EXECUTE FUNCTION capture_tenant_notification();

CREATE VIEW notification_recipients WITH (security_invoker=true) AS
 SELECT a.id account_id,o.id tenant_id,a.username email,(a.active AND o.enabled) enabled,o.subscription_end deadline,
 CASE WHEN o.subscription_end>now() THEN 'active' WHEN o.subscription_end='epoch'::timestamptz THEN 'pending' ELSE 'expired' END subscription_state
 FROM accounts a JOIN outlets o ON o.id=a.tenant_id WHERE a.role='OWNER';
REVOKE ALL ON notification_recipients FROM PUBLIC;
GRANT SELECT ON notification_recipients TO laundry_control;
CREATE TABLE notification_send_budget (
 day date PRIMARY KEY,
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 60)
);
REVOKE ALL ON notification_send_budget FROM PUBLIC;
ALTER TABLE notification_send_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_send_budget FORCE ROW LEVEL SECURITY;
CREATE POLICY notification_budget_control ON notification_send_budget TO laundry_control USING(true) WITH CHECK(true);
CREATE POLICY notification_migration ON notification_outbox TO laundry_migrator USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE,DELETE ON notification_send_budget TO laundry_control;
