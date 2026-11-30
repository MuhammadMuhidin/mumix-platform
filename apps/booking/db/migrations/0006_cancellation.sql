CREATE TABLE cancellation_requests (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
 reason text NOT NULL, state text NOT NULL CHECK(state IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, operator_id uuid,
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 FOREIGN KEY(tenant_id,operator_id) REFERENCES accounts(tenant_id,id)
);
CREATE UNIQUE INDEX pending_cancellation ON cancellation_requests(tenant_id,booking_id) WHERE state='pending';
ALTER TABLE reschedules ADD COLUMN resolved_at timestamptz;
ALTER TABLE reschedules ADD COLUMN operator_id uuid;
ALTER TABLE reschedules ADD FOREIGN KEY(tenant_id,operator_id) REFERENCES accounts(tenant_id,id);
ALTER TABLE reschedules ADD COLUMN receipt_id uuid;
ALTER TABLE reschedules ADD FOREIGN KEY(tenant_id,receipt_id) REFERENCES ledger(tenant_id,id);
ALTER TABLE reschedules ADD UNIQUE(tenant_id,receipt_id);
