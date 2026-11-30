-- Add optional subscription marketing metadata; existing sale prices/history stay intact.
BEGIN;
ALTER TABLE plans ADD COLUMN regular_price bigint, ADD COLUMN featured boolean NOT NULL DEFAULT false;
ALTER TABLE plans ADD CONSTRAINT plans_regular_price_valid
 CHECK (regular_price IS NULL OR (regular_price > price AND regular_price <= 1000000000000));
CREATE UNIQUE INDEX plans_one_active_featured ON plans (featured) WHERE active AND featured;
COMMIT;
