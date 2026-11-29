BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE plans ADD COLUMN description text NOT NULL DEFAULT ''
 CHECK (length(description) <= 200);
GRANT UPDATE(description) ON plans TO cash_control;

-- Keep published_plans() for compatibility with the previous application release.
CREATE FUNCTION published_plan_details() RETURNS TABLE(name text,days integer,price text,description text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.name,p.days,p.price::text,p.description
 FROM plans p WHERE p.available ORDER BY p.price,p.days,p.name,p.id LIMIT 100
$$;
REVOKE ALL ON FUNCTION published_plan_details() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION published_plan_details() TO cash_public;
COMMIT;
