CREATE FUNCTION kos_private_lease(p_hash text,p_page integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $portal$
 SELECT jsonb_build_object('id',l.id,'business',t.name,'contact',t.contact,'timezone',t.timezone,'room',r.name,'start',l.starts_on,'end',l.ends_on,'cycle',l.cycle,
 'invoices',coalesce((SELECT jsonb_agg(v ORDER BY v->>'dueOn' DESC,v->>'id') FROM
   (SELECT jsonb_build_object('id',i.id,'dueOn',i.due_on,'endsOn',i.ends_on,'rent',i.rent,
    'charges',coalesce((SELECT jsonb_agg(jsonb_build_object('kind',c.kind,'description',c.description,'amount',c.amount) ORDER BY c.id) FROM rent_charges c WHERE c.tenant_id=i.tenant_id AND c.invoice_id=i.id),'[]'::jsonb),
    'paid',coalesce((SELECT sum(p.amount) FROM rent_payments p WHERE p.tenant_id=i.tenant_id AND p.invoice_id=i.id),0)) AS v
    FROM rent_invoices i WHERE i.tenant_id=l.tenant_id AND i.lease_id=l.id ORDER BY i.due_on DESC,i.id LIMIT 26 OFFSET ((p_page-1)*25)) q),'[]'::jsonb))
 FROM leases l JOIN outlets t ON t.id=l.tenant_id JOIN rooms r ON r.tenant_id=l.tenant_id AND r.id=l.room_id WHERE l.token_hash=p_hash AND t.enabled AND p_page BETWEEN 1 AND 100000
$portal$;
REVOKE ALL ON FUNCTION kos_private_lease(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kos_private_lease(text,integer) TO kos_control;
CREATE FUNCTION kos_public_rooms(p_slug text,p_page integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $portal$
 SELECT jsonb_build_object('business',o.name,'address',o.address,'contact',o.contact,
 'rooms',coalesce((SELECT jsonb_agg(v ORDER BY v->>'name',v->>'id') FROM
  (SELECT jsonb_build_object('id',r.id,'name',r.name,'description',r.description,'monthlyPrice',r.monthly_price,'yearlyPrice',r.yearly_price) AS v FROM rooms r
   WHERE r.tenant_id=o.id AND r.active AND r.public_visible
    AND NOT EXISTS(SELECT 1 FROM leases l WHERE l.tenant_id=r.tenant_id AND l.room_id=r.id AND daterange(l.starts_on,l.ends_on,'[)') @> ((clock_timestamp() AT TIME ZONE o.timezone)::date))
   ORDER BY r.name,r.id LIMIT 26 OFFSET ((p_page-1)*25)) q),'[]'::jsonb))
 FROM outlets o WHERE o.slug=p_slug AND o.enabled AND o.subscription_end>clock_timestamp() AND p_page BETWEEN 1 AND 100000
$portal$;
REVOKE ALL ON FUNCTION kos_public_rooms(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kos_public_rooms(text,integer) TO kos_control;
