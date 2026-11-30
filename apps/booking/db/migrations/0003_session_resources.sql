CREATE TABLE session_resources (
 tenant_id uuid NOT NULL, session_id uuid NOT NULL, resource_id uuid NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 PRIMARY KEY(tenant_id,session_id,resource_id),
 FOREIGN KEY(tenant_id,session_id) REFERENCES service_sessions(tenant_id,id),
 FOREIGN KEY(tenant_id,resource_id) REFERENCES resources(tenant_id,id)
);
CREATE INDEX session_resource_calendar ON session_resources(tenant_id,resource_id,starts_at,ends_at);
