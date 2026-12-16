-- Allow only authenticated, entitled owners to edit their own profile.
GRANT UPDATE(name,address,contact,timezone) ON outlets TO kos_tenant;
CREATE POLICY owner_profile_update ON outlets FOR UPDATE TO kos_tenant
 USING(business_scope(id,true,true)) WITH CHECK(business_scope(id,true,true));
ALTER TABLE outlets ADD CHECK(length(address)<=500 AND (contact='' OR contact ~ '^[0-9]{8,15}$'));
CREATE FUNCTION guard_profile_timezone() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $profile$
BEGIN
 IF NEW.timezone IS DISTINCT FROM OLD.timezone AND EXISTS(SELECT 1 FROM leases WHERE tenant_id=OLD.id) THEN
  RAISE EXCEPTION 'Timezone locked by operational history' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$profile$;
REVOKE ALL ON FUNCTION guard_profile_timezone() FROM PUBLIC;
CREATE TRIGGER profile_timezone_guard BEFORE UPDATE OF timezone ON outlets FOR EACH ROW EXECUTE FUNCTION guard_profile_timezone();
ALTER TABLE outlets ADD CONSTRAINT kos_reserved_status_slug CHECK(slug <> 'status');
