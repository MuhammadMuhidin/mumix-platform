ALTER TABLE bookings ADD COLUMN checked_in_at timestamptz;
ALTER TABLE bookings ADD COLUMN completed_at timestamptz;
ALTER TABLE bookings ADD COLUMN attendance_actor_id uuid;
ALTER TABLE bookings ADD FOREIGN KEY(tenant_id,attendance_actor_id) REFERENCES accounts(tenant_id,id);
