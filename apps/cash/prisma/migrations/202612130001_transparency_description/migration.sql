BEGIN;

-- Notification worker resolves member name and period for proof-ready emails.
CREATE FUNCTION notification_cash_proof_details(p_tenant uuid, p_proof uuid) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $notification$
  SELECT m.name || ' · periode ' || to_char(i.period, 'YYYY-MM')
  FROM payment_proofs pp
  JOIN invoices i ON (i.tenant_id, i.id) = (pp.tenant_id, pp.invoice_id)
  JOIN members m ON (m.tenant_id, m.id) = (i.tenant_id, i.member_id)
  WHERE pp.tenant_id = p_tenant AND pp.id = p_proof AND pp.ready
$notification$;
REVOKE ALL ON FUNCTION notification_cash_proof_details(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION notification_cash_proof_details(uuid,uuid) TO cash_control;

COMMIT;
