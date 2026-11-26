BEGIN;
CREATE FUNCTION preserve_tenant_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.id <> NEW.id OR OLD.owner_id <> NEW.owner_id THEN
  RAISE EXCEPTION 'immutable tenant identity' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER immutable_tenant BEFORE UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION preserve_tenant_identity();

CREATE FUNCTION check_portal_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' AND NEW.status <> 'DRAFT' THEN
  RAISE EXCEPTION 'draft required' USING ERRCODE='23514';
 ELSIF TG_OP='UPDATE' AND (OLD.status='ARCHIVED' OR (OLD.status='PUBLISHED' AND NEW.status='DRAFT')) THEN
  RAISE EXCEPTION 'invalid portal transition' USING ERRCODE='23514';
 END IF;
 IF NEW.status='PUBLISHED' AND NOT EXISTS (SELECT FROM slug_registry WHERE tenant_id=NEW.tenant_id AND NOT retired AND locked_at IS NOT NULL) THEN
  RAISE EXCEPTION 'locked slug required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER portal_transition BEFORE INSERT OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION check_portal_transition();
COMMIT;
