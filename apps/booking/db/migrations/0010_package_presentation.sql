ALTER TABLE packages
 ADD COLUMN regular_price bigint,
 ADD COLUMN featured boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT packages_regular_price_valid CHECK (regular_price IS NULL OR (regular_price > price AND regular_price <= 1000000000000)),
 ADD CONSTRAINT packages_featured_active CHECK (NOT featured OR active);
CREATE UNIQUE INDEX packages_one_featured ON packages (featured) WHERE featured AND active;
