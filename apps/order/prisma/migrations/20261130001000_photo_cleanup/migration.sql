BEGIN;
CREATE TABLE photo_cleanup (
 tenant_id uuid NOT NULL REFERENCES outlets(id),
 object_key text NOT NULL,
 eligible_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id,object_key),
 CHECK (split_part(object_key,'/',1)=tenant_id::text AND object_key ~ '^[a-f0-9-]{36}/menu/[a-f0-9-]{36}\.jpg$')
);
CREATE INDEX photo_cleanup_due ON photo_cleanup(tenant_id,eligible_at);
ALTER TABLE photo_cleanup ENABLE ROW LEVEL SECURITY;
CREATE POLICY photo_cleanup_scope ON photo_cleanup TO order_tenant
 USING (tenant_id=tenant_scope()) WITH CHECK (tenant_id=tenant_scope());
GRANT SELECT,INSERT,DELETE ON photo_cleanup TO order_tenant;

-- Skip a staged row while its uploader is committing the menu reference.
CREATE FUNCTION retired_photo_keys() RETURNS TABLE(object_key text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT c.object_key FROM photo_cleanup c
 WHERE c.tenant_id=tenant_scope() AND c.eligible_at<=clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM menu_items m WHERE m.tenant_id=c.tenant_id AND m.photo_key=c.object_key)
 ORDER BY c.eligible_at LIMIT 4 FOR UPDATE OF c SKIP LOCKED
$$;
REVOKE ALL ON FUNCTION retired_photo_keys() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION retired_photo_keys() TO order_tenant;

CREATE FUNCTION retire_menu_photo() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.photo_key IS NOT NULL AND (TG_OP='DELETE' OR NEW.photo_key IS DISTINCT FROM OLD.photo_key) THEN
  INSERT INTO photo_cleanup VALUES(OLD.tenant_id,OLD.photo_key,clock_timestamp());
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER retire_menu_photo AFTER UPDATE OF photo_key OR DELETE ON menu_items
 FOR EACH ROW EXECUTE FUNCTION retire_menu_photo();
REVOKE ALL ON FUNCTION retire_menu_photo() FROM PUBLIC;
COMMIT;
