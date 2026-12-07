-- A previously used entry must be archived, even if its line is later removed.
DELETE FROM order_lines WHERE order_id='60000000-0000-4000-8000-000000000001';
SET LOCAL ROLE order_tenant;
SELECT set_config('mumix.tenant_id','10000000-0000-4000-8000-000000000001',true);

DO $$
BEGIN
 BEGIN
  PERFORM remove_catalog_entry(repeat('b',64),'menu','40000000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'Cashier removed catalog';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM remove_catalog_entry(repeat('a',64),'category','30000000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'Cross-tenant removal accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Catalog entry not found' THEN RAISE; END IF;
 END;
 PERFORM remove_catalog_entry(repeat('a',64),'menu','40000000-0000-4000-8000-000000000002');
 IF EXISTS(SELECT 1 FROM menu_items WHERE id='40000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Unused menu not deleted'; END IF;
 PERFORM remove_catalog_entry(repeat('a',64),'option','50000000-0000-4000-8000-000000000001');
 PERFORM remove_catalog_entry(repeat('a',64),'menu','40000000-0000-4000-8000-000000000001');
 IF NOT EXISTS(SELECT 1 FROM menu_items WHERE id='40000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL AND NOT active) THEN RAISE EXCEPTION 'Used menu lost'; END IF;
 IF NOT EXISTS(SELECT 1 FROM menu_options WHERE id='50000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Used option lost'; END IF;
 PERFORM remove_catalog_entry(repeat('a',64),'category','30000000-0000-4000-8000-000000000001');
 IF NOT EXISTS(SELECT 1 FROM categories WHERE id='30000000-0000-4000-8000-000000000001' AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Used category lost'; END IF;
 BEGIN
  DELETE FROM menu_items;
  RAISE EXCEPTION 'Direct deletion accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
ROLLBACK;
