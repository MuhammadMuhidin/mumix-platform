BEGIN;
CREATE TABLE notification_relay_outbox(
 key text PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('invitation.published','invitation.reminder-7','invitation.reminder-1','invitation.expired')),
 order_id uuid NOT NULL,
 deadline timestamptz,
 next_attempt_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','forwarded','expired')),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON notification_relay_outbox FROM PUBLIC;
CREATE INDEX notification_relay_pending ON notification_relay_outbox(next_attempt_at,key) WHERE status='queued';

-- Same calendar-month rule as invitationDeadline() and dueForExpiry().
CREATE FUNCTION schedule_invitation_notification(p_order uuid,p_published timestamp) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
DECLARE deadline timestamptz; d integer; reminder_at timestamptz;
BEGIN
 IF p_published IS NULL THEN RETURN; END IF;
 deadline:=((p_published+interval '7 hours')+interval '1 month'-interval '7 hours') AT TIME ZONE 'UTC';
 FOREACH d IN ARRAY ARRAY[7,1] LOOP
  reminder_at:=((deadline AT TIME ZONE 'Asia/Jakarta')::date-d+time '08:00') AT TIME ZONE 'Asia/Jakarta';
  IF reminder_at>=clock_timestamp() AND reminder_at<deadline THEN
   INSERT INTO notification_relay_outbox(key,kind,order_id,deadline,next_attempt_at,valid_until)
   VALUES('invitation.reminder-'||d||':'||p_order::text,'invitation.reminder-'||d,p_order,deadline,reminder_at,least(reminder_at+interval '16 hours',deadline))
   ON CONFLICT(key) DO NOTHING;
  END IF;
 END LOOP;
END;
$notification$;
REVOKE ALL ON FUNCTION schedule_invitation_notification(uuid,timestamp) FROM PUBLIC;
CREATE FUNCTION capture_invitation_notification() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $notification$
DECLARE deadline timestamptz;
BEGIN
 IF NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF NEW.status='LIVE' THEN
  deadline:=((NEW."publishedAt"+interval '7 hours')+interval '1 month'-interval '7 hours') AT TIME ZONE 'UTC';
  INSERT INTO notification_relay_outbox(key,kind,order_id,deadline,next_attempt_at,valid_until)
  VALUES('invitation.published:'||NEW."orderId"::text,'invitation.published',NEW."orderId",deadline,clock_timestamp(),clock_timestamp()+interval '24 hours') ON CONFLICT(key) DO NOTHING;
  PERFORM schedule_invitation_notification(NEW."orderId",NEW."publishedAt");
 ELSIF NEW.status='EXPIRED' THEN
  UPDATE notification_relay_outbox SET status='expired',updated_at=clock_timestamp()
  WHERE order_id=NEW."orderId" AND status='queued' AND kind IN ('invitation.reminder-7','invitation.reminder-1','invitation.published');
  INSERT INTO notification_relay_outbox(key,kind,order_id,deadline,next_attempt_at,valid_until)
  VALUES('invitation.expired:'||NEW."orderId"::text,'invitation.expired',NEW."orderId",NEW."expiredAt" AT TIME ZONE 'UTC',clock_timestamp(),clock_timestamp()+interval '24 hours') ON CONFLICT(key) DO NOTHING;
 END IF;
 RETURN NEW;
END;
$notification$;
REVOKE ALL ON FUNCTION capture_invitation_notification() FROM PUBLIC;
CREATE TRIGGER system_invitation_notification AFTER UPDATE OF status ON "Invitation" FOR EACH ROW EXECUTE FUNCTION capture_invitation_notification();
DO $grants$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='invitation_runtime') THEN
  GRANT EXECUTE ON FUNCTION schedule_invitation_notification(uuid,timestamp) TO invitation_runtime;
 END IF;
END;
$grants$;
-- Current live invitations receive future reminders only.
SELECT schedule_invitation_notification("orderId","publishedAt") FROM "Invitation" WHERE status='LIVE';
COMMIT;
