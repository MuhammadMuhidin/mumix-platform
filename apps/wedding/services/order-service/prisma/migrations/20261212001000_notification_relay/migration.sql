BEGIN;
CREATE TABLE notification_relay_outbox(
 key text PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('invitation.assigned')),
 order_id uuid NOT NULL,
 deadline timestamptz,
 next_attempt_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','forwarded','expired')),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON notification_relay_outbox FROM PUBLIC;
CREATE INDEX notification_relay_pending ON notification_relay_outbox(next_attempt_at,key) WHERE status='queued';

CREATE FUNCTION capture_assignment_notification() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
BEGIN
 IF NEW.status='ASSIGNED' THEN
  INSERT INTO notification_relay_outbox(key,kind,order_id,next_attempt_at,valid_until)
  VALUES('invitation.assigned:'||NEW.id::text,'invitation.assigned',NEW.id,clock_timestamp(),clock_timestamp()+interval '24 hours') ON CONFLICT(key) DO NOTHING;
 END IF;
 RETURN NEW;
END;
$notification$;
REVOKE ALL ON FUNCTION capture_assignment_notification() FROM PUBLIC;
CREATE TRIGGER system_assignment_notification AFTER INSERT ON "Order" FOR EACH ROW EXECUTE FUNCTION capture_assignment_notification();
COMMIT;
