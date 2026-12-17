-- Called only after the new pools have authenticated and passed their catalog checks.
BEGIN;
SELECT pg_advisory_xact_lock(78162041);
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM public.schema_migrations WHERE name='0018_role_separation.sql')
    OR has_schema_privilege('booking_runtime','public','USAGE')
    OR EXISTS (SELECT FROM pg_stat_activity WHERE usename='booking_runtime') THEN
   RAISE EXCEPTION 'Booking cutover incomplete or legacy clients still active';
 END IF;
END $$;
ALTER ROLE booking_runtime NOLOGIN PASSWORD NULL;
SELECT format('REVOKE ALL ON DATABASE %I FROM booking_runtime',current_database()) \gexec
COMMIT;
