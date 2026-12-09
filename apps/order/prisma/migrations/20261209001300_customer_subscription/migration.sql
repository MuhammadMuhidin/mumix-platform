-- Read-only subscription snapshots, scoped to the authenticated tenant.
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY control_subscription ON subscriptions TO order_control USING(true) WITH CHECK(true);
CREATE POLICY tenant_subscription ON subscriptions FOR SELECT TO order_tenant USING(tenant_id=tenant_scope());
GRANT SELECT(tenant_id,plan_name,duration_days,starts_at,ends_at) ON subscriptions TO order_tenant;
