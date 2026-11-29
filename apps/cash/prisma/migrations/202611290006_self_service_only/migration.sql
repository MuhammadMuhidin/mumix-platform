BEGIN;
SET LOCAL lock_timeout = '5s';
-- Keep token-linked historical proofs and existing explicit disclosure choices.
-- Retire the legacy upload entry points; do not delete financial or audit records.
REVOKE EXECUTE ON FUNCTION has_proof_invitation(text,text), submit_proof(text,text,text,text,integer,boolean,uuid) FROM cash_public;
REVOKE INSERT ON proof_tokens FROM cash_tenant;

CREATE OR REPLACE FUNCTION transparency_for_slug(s text, start_on date, end_on date, is_report boolean)
RETURNS TABLE(name text, slug text, timezone text, "asOf" timestamptz, "from" text, "to" text,
 reports boolean, proof boolean, data jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 p profiles;
 as_of timestamptz := statement_timestamp();
 today date;
 first_day date;
 last_day date;
 has_proof boolean;
 previous_tenant text := current_setting('cash.tenant',true);
BEGIN
 SELECT f.* INTO p FROM portal_for_slug(s) eligible JOIN slug_registry k ON k.slug=eligible.slug
 JOIN profiles f ON f.tenant_id=k.tenant_id;
 IF NOT FOUND OR (is_report AND NOT p.show_reports) THEN RETURN; END IF;
 today := (as_of AT TIME ZONE p.timezone)::date;
 first_day := coalesce(start_on,date_trunc('month',today)::date);
 last_day := least(coalesce(end_on,today),today);
 IF first_day>last_day OR last_day-first_day>365 OR last_day>today THEN RETURN; END IF;
 has_proof := p.allow_proofs IS TRUE AND p.self_service_proofs;
 PERFORM set_config('cash.tenant',p.tenant_id::text,true);
 RETURN QUERY SELECT p.name,s,p.timezone,as_of,first_day::text,last_day::text,p.show_reports,has_proof,
  CASE WHEN p.show_balance OR p.show_movements OR p.show_transactions OR p.show_contributions OR p.show_payment_status
   THEN transparency_snapshot(p.tenant_id,first_day,last_day,today,
     ARRAY[p.show_balance,p.show_movements,p.show_transactions,p.show_contributions,p.show_payment_status])
  END;
 PERFORM set_config('cash.tenant',coalesce(previous_tenant,''),true);
END $$;
COMMIT;
