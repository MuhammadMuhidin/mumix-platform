-- Products are independent; enforce idempotency of manual activation/renewal.
ALTER TABLE subscriptions ADD COLUMN request_key uuid UNIQUE;
