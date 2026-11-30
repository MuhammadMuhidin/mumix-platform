CREATE TABLE media_assets (
 tenant_id uuid NOT NULL REFERENCES tenants(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 purpose text NOT NULL CHECK(purpose IN ('logo','cover','service','resource','qris')),
 service_id uuid, resource_id uuid, object_key text NOT NULL UNIQUE,
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,service_id) REFERENCES services(tenant_id,id),
 FOREIGN KEY(tenant_id,resource_id) REFERENCES resources(tenant_id,id),
 CHECK ((purpose='service')=(service_id IS NOT NULL)), CHECK ((purpose='resource')=(resource_id IS NOT NULL))
);
CREATE UNIQUE INDEX current_brand_asset ON media_assets(tenant_id,purpose) WHERE active AND purpose IN ('logo','cover');
CREATE UNIQUE INDEX current_service_asset ON media_assets(tenant_id,service_id) WHERE active AND purpose='service';
CREATE UNIQUE INDEX current_resource_asset ON media_assets(tenant_id,resource_id) WHERE active AND purpose='resource';
