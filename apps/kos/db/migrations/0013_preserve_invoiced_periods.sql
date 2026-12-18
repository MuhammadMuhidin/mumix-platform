-- guard_rent_invoice locks the lease when issuing an invoice. The reverse
-- check runs under the same row lock when the lease end is edited.
CREATE FUNCTION guard_invoiced_lease_end() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.ends_on IS DISTINCT FROM OLD.ends_on AND EXISTS (
  SELECT FROM public.rent_invoices i WHERE i.tenant_id=OLD.tenant_id AND i.lease_id=OLD.id
   AND (i.ends_on>NEW.ends_on OR i.review_note IS NOT NULL)
 ) THEN
  RAISE EXCEPTION 'Lease end conflicts with issued invoices' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION guard_invoiced_lease_end() FROM PUBLIC;
CREATE TRIGGER invoiced_lease_end BEFORE UPDATE OF ends_on ON leases
 FOR EACH ROW EXECUTE FUNCTION guard_invoiced_lease_end();
