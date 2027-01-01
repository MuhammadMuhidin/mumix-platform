-- /register is the signup page. Existing published slugs are immutable and keep working;
-- a trigger rather than a CHECK so their rows can still be updated.
CREATE FUNCTION guard_register_slug() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public AS $guard$
BEGIN
 IF NEW.slug='register' THEN
  IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Slug register is reserved' USING ERRCODE='check_violation'; END IF;
  IF OLD.slug IS DISTINCT FROM NEW.slug OR (OLD.published_at IS NULL AND NEW.published_at IS NOT NULL) THEN
   RAISE EXCEPTION 'Slug register is reserved' USING ERRCODE='check_violation';
  END IF;
 END IF;
 RETURN NEW;
END;
$guard$;
REVOKE ALL ON FUNCTION guard_register_slug() FROM PUBLIC;
CREATE TRIGGER tenant_register_slug BEFORE INSERT OR UPDATE ON tenants
 FOR EACH ROW EXECUTE FUNCTION guard_register_slug();
