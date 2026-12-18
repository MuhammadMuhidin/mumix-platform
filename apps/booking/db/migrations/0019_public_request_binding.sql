-- The request key permits looking up a retry before its private digest is
-- known. Writing a result additionally requires the actual private booking.
REVOKE INSERT(tenant_id,action,key,request_hash,result) ON booking_api.idempotency FROM booking_public;
CREATE VIEW booking_api.new_requests WITH (security_barrier=true) AS
 SELECT * FROM booking_api.idempotency i
 WHERE (i.action='public_book' AND EXISTS (
   SELECT FROM booking_api.bookings b WHERE b.tenant_id=i.tenant_id
     AND b.id::text=i.result->>'id' AND b.source='public' AND b.operator_id IS NULL
 )) OR (i.action LIKE 'reschedule:%' AND EXISTS (
   SELECT FROM booking_api.bookings b WHERE b.tenant_id=i.tenant_id
     AND i.action='reschedule:'||b.id
 ))
 WITH CASCADED CHECK OPTION;
GRANT INSERT(tenant_id,action,key,request_hash,result) ON booking_api.new_requests TO booking_public;
