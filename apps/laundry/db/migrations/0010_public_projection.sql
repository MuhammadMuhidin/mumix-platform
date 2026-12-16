CREATE FUNCTION laundry_public_status(p_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $portal$
 SELECT jsonb_build_object('id',o.id,'business',t.name,'contact',t.contact,'timezone',t.timezone,'status',o.status,'total',o.total,'receivedAt',o.received_at,'dueAt',o.due_at,
 'paid',coalesce((SELECT sum(p.amount) FROM laundry_payments p WHERE p.tenant_id=o.tenant_id AND p.order_id=o.id),0),
 'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('name',l.service_name,'unit',l.unit,'quantity',l.quantity,'unitPrice',l.unit_price,'amount',l.amount) ORDER BY l.id) FROM laundry_lines l WHERE l.tenant_id=o.tenant_id AND l.order_id=o.id),'[]'::jsonb))
 FROM laundry_orders o JOIN outlets t ON t.id=o.tenant_id WHERE o.token_hash=p_hash AND t.enabled
$portal$;
REVOKE ALL ON FUNCTION laundry_public_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION laundry_public_status(text) TO laundry_control;
