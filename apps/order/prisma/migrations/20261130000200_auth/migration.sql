BEGIN;
CREATE TABLE rate_windows (
 key text PRIMARY KEY CHECK(key ~ '^[0-9a-f]{64}$'), expires_at timestamptz NOT NULL,
 hits int NOT NULL CHECK(hits>0)
);
CREATE INDEX rate_windows_expiry ON rate_windows(expires_at);
CREATE TABLE platform_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES accounts(id), action text NOT NULL, resource_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_audit_created ON platform_audit(created_at);
CREATE UNIQUE INDEX single_admin ON accounts(role) WHERE role='ADMIN';
GRANT SELECT,INSERT,UPDATE,DELETE ON rate_windows TO order_control;
GRANT SELECT,INSERT ON platform_audit TO order_control;
REVOKE UPDATE ON subscriptions FROM order_control;
CREATE FUNCTION principal(p_hash text)
RETURNS TABLE(account_id uuid,role account_role,tenant_id uuid,must_change_password boolean,entitled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT a.id,a.role,a.tenant_id,a.must_change_password,
  (a.role='ADMIN' OR (o.enabled AND o.subscription_end>now()))
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN outlets o ON o.id=a.tenant_id
 WHERE s.token_hash=p_hash AND s.expires_at>now() AND a.active
 AND (a.role<>'CASHIER' OR (o.enabled AND o.subscription_end>now()))
 AND (a.role='ADMIN' OR o.enabled)
$$;
REVOKE ALL ON FUNCTION principal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION principal(text) TO order_control,order_tenant;
CREATE FUNCTION provision_outlet_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO outlet_settings(tenant_id) VALUES(NEW.id);
 INSERT INTO payment_methods(tenant_id,name,kind) VALUES(NEW.id,'Tunai','CASH');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION provision_outlet_defaults() FROM PUBLIC;
CREATE TRIGGER provision_defaults AFTER INSERT ON outlets FOR EACH ROW EXECUTE FUNCTION provision_outlet_defaults();
-- Preserve expired pending orders on renewal; never revive them. Collection markers require reconciliation.
CREATE FUNCTION close_elapsed_orders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.subscription_end<=clock_timestamp() OR NOT NEW.enabled THEN
  UPDATE orders SET status='EXPIRED',lock_owner=NULL,lock_token_hash=NULL,lock_expires_at=NULL
  WHERE tenant_id=OLD.id AND status='PENDING' AND payment_started_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION close_elapsed_orders() FROM PUBLIC;
CREATE TRIGGER close_elapsed BEFORE UPDATE OF subscription_end,enabled ON outlets FOR EACH ROW EXECUTE FUNCTION close_elapsed_orders();
COMMIT;
