CREATE TABLE request_limits (
 key text PRIMARY KEY, window_start timestamptz NOT NULL, attempts integer NOT NULL CHECK(attempts>0)
);
CREATE INDEX request_limits_expiry ON request_limits(window_start);
