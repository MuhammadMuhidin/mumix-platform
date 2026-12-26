BEGIN;
-- Grant order_control (admin dashboard path) SELECT on audit_events for Monitoring page.
GRANT SELECT ON audit_events TO order_control;
-- RLS policy: admin control-plane role can read all audit events regardless of tenant scope.
CREATE POLICY control_audit_events ON audit_events FOR SELECT TO order_control USING (true);
COMMIT;
