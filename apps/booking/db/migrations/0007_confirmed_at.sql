ALTER TABLE bookings ADD COLUMN confirmed_at timestamptz;
UPDATE bookings SET confirmed_at=updated_at WHERE status IN ('confirmed','checked_in','completed','no_show');
CREATE FUNCTION record_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='confirmed' AND NEW.confirmed_at IS NULL THEN NEW.confirmed_at=now(); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER record_booking_confirmation BEFORE INSERT OR UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION record_confirmation();
