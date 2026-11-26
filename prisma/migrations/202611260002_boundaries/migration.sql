BEGIN;
ALTER TABLE accounts ADD CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
 ADD CHECK (password_hash IS NULL OR password_hash LIKE '$argon2id$%');
ALTER TABLE plans ADD CHECK (days BETWEEN 1 AND 3660 AND price >= 0 AND length(name) BETWEEN 1 AND 100);
ALTER TABLE subscriptions ADD CHECK (ends_at > starts_at AND days BETWEEN 1 AND 3660 AND price >= 0);
ALTER TABLE profiles ADD CHECK (length(btrim(name)) BETWEEN 1 AND 100);
ALTER TABLE subscription_events ADD CHECK (action IN ('ACTIVATE','RENEW','REVOKE'));
ALTER TABLE tenants ADD UNIQUE(id,owner_id);
ALTER TABLE tenant_audit_events ADD CONSTRAINT audit_actor_owner FOREIGN KEY (tenant_id,actor_id)
 REFERENCES tenants(id,owner_id);

-- A customer and its tenant form a single onboarding transaction.
CREATE FUNCTION check_owner() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_TABLE_NAME='accounts' THEN
  IF (NEW.role='CUSTOMER') <> EXISTS(SELECT FROM tenants WHERE owner_id=NEW.id) THEN
   RAISE EXCEPTION 'customer ownership required' USING ERRCODE='23514';
  END IF;
 ELSIF NOT EXISTS(SELECT FROM accounts WHERE id=NEW.owner_id AND role='CUSTOMER') THEN
  RAISE EXCEPTION 'customer ownership required' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER customer_tenant AFTER INSERT ON accounts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_owner();
CREATE CONSTRAINT TRIGGER tenant_customer AFTER INSERT ON tenants DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_owner();

CREATE FUNCTION valid_slug(s text) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
 SELECT length(s) BETWEEN 3 AND 50 AND s COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
 AND s <> ALL(ARRAY['admin','administrator','dashboard','api','auth','login','logout','register','signup','member','members','customer','customers','public','static','assets','next','health','readiness','settings','support','help','www','mail','billing','payment','payments','report','reports','account','accounts','plans','subscription','subscriptions','cash','mumix','robots','favicon','sitemap','reset','activate','monitoring']);
$$;
ALTER TABLE slug_registry ADD CHECK(valid_slug(slug));
CREATE UNIQUE INDEX one_current_slug ON slug_registry(tenant_id) WHERE NOT retired;
CREATE FUNCTION protect_slug() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.locked_at IS NOT NULL OR OLD.retired OR OLD.slug <> NEW.slug OR OLD.tenant_id <> NEW.tenant_id THEN
  RAISE EXCEPTION 'permanent slug' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER immutable_slug BEFORE UPDATE ON slug_registry FOR EACH ROW EXECUTE FUNCTION protect_slug();

CREATE FUNCTION effective_subscription(t uuid) RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT coalesce((SELECT CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED'
  WHEN starts_at > clock_timestamp() THEN 'PENDING' WHEN ends_at <= clock_timestamp() THEN 'EXPIRED'
  ELSE 'ACTIVE' END FROM subscriptions WHERE tenant_id=t),'PENDING');
$$;
CREATE FUNCTION current_tenant() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('cash.tenant', true),'')::uuid
$$;
CREATE FUNCTION tenant_writable() RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT effective_subscription(current_tenant())='ACTIVE' AND EXISTS(
 SELECT FROM tenants t JOIN accounts a ON a.id=t.owner_id WHERE t.id=current_tenant() AND a.status='ACTIVE')
$$;

-- Lock account before session to serialize reset/suspend and credential use.
CREATE FUNCTION principal(h text) RETURNS TABLE(user_id uuid,role text,tenant_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE uid uuid; r text;
BEGIN
 SELECT s.user_id INTO uid FROM sessions s WHERE s.token_hash=h;
 IF uid IS NULL THEN RETURN; END IF;
 SELECT a.role::text INTO r FROM accounts a WHERE a.id=uid AND a.status='ACTIVE' FOR SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE sessions s SET last_seen=clock_timestamp() WHERE s.token_hash=h AND s.revoked_at IS NULL
 AND s.last_seen > clock_timestamp()-interval '30 minutes' AND s.expires_at > clock_timestamp();
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT uid,r,t.id FROM (SELECT 1) dummy LEFT JOIN tenants t ON t.owner_id=uid;
END $$;
CREATE FUNCTION lock_tenant(t uuid) RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT FROM tenants WHERE id=t FOR UPDATE
$$;
CREATE FUNCTION portal_for_slug(s text) RETURNS TABLE(name text,slug text) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.name,k.slug FROM slug_registry k JOIN profiles p ON p.tenant_id=k.tenant_id
 JOIN tenants t ON t.id=k.tenant_id JOIN accounts a ON a.id=t.owner_id
 WHERE k.slug=s AND NOT k.retired AND k.locked_at IS NOT NULL AND p.status='PUBLISHED'
 AND a.status='ACTIVE' AND effective_subscription(t.id)='ACTIVE'
$$;
CREATE FUNCTION slug_available(s text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT valid_slug(s) AND NOT EXISTS(SELECT FROM slug_registry WHERE slug=s)
$$;
CREATE FUNCTION published_plans() RETURNS TABLE(name text,days integer,price text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.name,p.days,p.price::text FROM plans p WHERE available ORDER BY p.price,p.name LIMIT 100
$$;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE slug_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE slug_registry FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_audit_events FORCE ROW LEVEL SECURITY;
DO $policies$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['profiles','slug_registry','tenant_audit_events'] LOOP
  EXECUTE format('CREATE POLICY tenant_read ON %I FOR SELECT TO cash_tenant USING (tenant_id=current_tenant())',tbl);
  EXECUTE format('CREATE POLICY tenant_insert ON %I FOR INSERT TO cash_tenant WITH CHECK (tenant_id=current_tenant() AND tenant_writable())',tbl);
  IF tbl <> 'tenant_audit_events' THEN
   EXECUTE format('CREATE POLICY tenant_update ON %I FOR UPDATE TO cash_tenant USING (tenant_id=current_tenant() AND tenant_writable()) WITH CHECK (tenant_id=current_tenant() AND tenant_writable())',tbl);
   EXECUTE format('CREATE POLICY resolver_read ON %I FOR SELECT TO cash_migrator USING (true)',tbl);
  END IF;
 END LOOP;
END $policies$;

-- All grants are explicit. Runtime credentials never inherit each other.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION principal(text) TO cash_control,cash_tenant;
GRANT EXECUTE ON FUNCTION effective_subscription(uuid),lock_tenant(uuid) TO cash_control,cash_tenant;
GRANT EXECUTE ON FUNCTION current_tenant(),tenant_writable(),valid_slug(text),slug_available(text) TO cash_tenant;
GRANT EXECUTE ON FUNCTION portal_for_slug(text),published_plans() TO cash_public;
GRANT SELECT,INSERT ON accounts,tenants,platform_audit_events,subscription_events TO cash_control;
GRANT UPDATE(password_hash,status) ON accounts TO cash_control;
GRANT SELECT,INSERT ON sessions,plans,subscriptions TO cash_control;
GRANT UPDATE(revoked_at) ON sessions TO cash_control;
GRANT UPDATE(name,days,price,available) ON plans TO cash_control;
GRANT UPDATE(plan_id,plan_name,days,price,starts_at,ends_at,revoked_at) ON subscriptions TO cash_control;
GRANT SELECT,INSERT,UPDATE,DELETE ON credentials TO cash_control;
GRANT SELECT,INSERT ON profiles,slug_registry,tenant_audit_events TO cash_tenant;
GRANT UPDATE(name,timezone,status) ON profiles TO cash_tenant;
GRANT UPDATE(retired,locked_at) ON slug_registry TO cash_tenant;
CREATE FUNCTION consume_limit(k text, maximum integer, seconds integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE n integer;
BEGIN
 INSERT INTO rate_windows AS w (key,since,hits) VALUES(k,clock_timestamp(),1)
 ON CONFLICT(key) DO UPDATE SET
 hits=CASE WHEN w.since <= clock_timestamp()-make_interval(secs=>seconds) THEN 1 ELSE least(w.hits+1,maximum+1) END,
 since=CASE WHEN w.since <= clock_timestamp()-make_interval(secs=>seconds) THEN clock_timestamp() ELSE w.since END
 RETURNING hits INTO n;
 IF random()<0.01 THEN DELETE FROM rate_windows WHERE since < clock_timestamp()-interval '1 day'; END IF;
 RETURN n<=maximum;
END $$;
REVOKE ALL ON FUNCTION consume_limit(text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consume_limit(text,integer,integer) TO cash_control,cash_public;
COMMIT;
