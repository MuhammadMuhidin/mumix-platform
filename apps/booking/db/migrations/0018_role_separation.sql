-- Provision principals separately. Never grant CREATEROLE to the schema owner.
DO $$
BEGIN
 IF current_user <> 'booking_migrator' OR
    (SELECT count(*) FROM pg_roles r WHERE rolname IN ('booking_migrator','booking_control','booking_tenant','booking_public')
      AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
      AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)) <> 4
    OR NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='booking_api' AND nspowner=current_user::regrole)
    OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','S') AND relowner<>current_user::regrole)
 THEN RAISE EXCEPTION 'Invalid Booking provisioning'; END IF;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM booking_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM booking_runtime;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC,booking_runtime,booking_control,booking_tenant,booking_public;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC,booking_runtime,booking_control,booking_tenant,booking_public;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC,booking_runtime,booking_control,booking_tenant,booking_public;
REVOKE ALL ON SCHEMA public,booking_api FROM PUBLIC,booking_runtime,booking_control,booking_tenant,booking_public;
GRANT USAGE ON SCHEMA public TO booking_control,booking_tenant,booking_public;
GRANT USAGE ON SCHEMA booking_api TO booking_public;
GRANT SELECT ON schema_migrations TO booking_control;
GRANT SELECT,INSERT,UPDATE,DELETE ON login_attempts,request_limits,sessions,customer_password_tokens,
 customer_password_outbox,customer_password_rate_limits,customer_email_change_notices,notification_outbox,notification_send_budget TO booking_control;
GRANT SELECT,INSERT,UPDATE ON tenants,accounts,packages TO booking_control;
GRANT SELECT,INSERT ON subscriptions TO booking_control;
GRANT SELECT ON notification_recipients TO booking_control;
GRANT EXECUTE ON FUNCTION enqueue_system_notification(text,text,uuid,text,timestamptz,timestamptz,timestamptz),
 schedule_subscription_notifications(uuid,timestamptz) TO booking_control;

DO $$
DECLARE relation_name text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY['services','resources','service_resources','service_sessions','session_resources',
  'blocks','payment_methods','bookings','reschedules','allocations','payment_proofs','operator_evidence','ledger',
  'refund_obligations','cancellation_requests','idempotency','media_assets'] LOOP
  EXECUTE format('ALTER POLICY booking_tenant_scope ON public.%I TO booking_tenant',relation_name);
 END LOOP;
 FOREACH relation_name IN ARRAY ARRAY['tenants','accounts','sessions','audit_events','subscriptions'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',relation_name);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',relation_name);
  EXECUTE format('CREATE POLICY migration_owner_access ON public.%I TO booking_migrator USING (true) WITH CHECK (true)',relation_name);
  IF relation_name <> 'audit_events' THEN
   EXECUTE format('CREATE POLICY control_access ON public.%I TO booking_control USING (true) WITH CHECK (true)',relation_name);
  END IF;
 END LOOP;
END $$;

CREATE FUNCTION public.booking_scope() RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT nullif(current_setting('booking.tenant_id',true),'')::uuid
$$;
GRANT EXECUTE ON FUNCTION public.booking_scope() TO booking_tenant,booking_public;
CREATE POLICY tenant_access ON tenants TO booking_tenant USING(id=booking_scope()) WITH CHECK(id=booking_scope());
CREATE POLICY tenant_accounts ON accounts TO booking_tenant USING(tenant_id=booking_scope() AND role='staff')
 WITH CHECK(tenant_id=booking_scope() AND role='staff');
CREATE POLICY tenant_staff_sessions ON sessions FOR DELETE TO booking_tenant USING
 (EXISTS (SELECT FROM accounts WHERE id=account_id AND role='staff'));
CREATE POLICY tenant_session_lookup ON sessions FOR SELECT TO booking_tenant USING
 (EXISTS (SELECT FROM accounts WHERE id=account_id AND role='staff'));
CREATE POLICY control_audit ON audit_events FOR INSERT TO booking_control WITH CHECK(true);
CREATE POLICY subscription_history ON audit_events FOR SELECT TO booking_control USING(action IN ('activate','renew'));
CREATE POLICY tenant_history ON audit_events TO booking_tenant USING(tenant_id=booking_scope()) WITH CHECK(tenant_id=booking_scope());
GRANT SELECT,INSERT ON audit_events TO booking_control,booking_tenant;
GRANT SELECT,UPDATE(name,slug,timezone,config,publication,published_at) ON tenants TO booking_tenant;
GRANT SELECT(id,tenant_id,role,username,active),INSERT(tenant_id,role,username,password_hash,must_change_password,temporary_password_expires_at),
 UPDATE(password_hash,must_change_password,temporary_password_expires_at,active) ON accounts TO booking_tenant;
GRANT SELECT(account_id,expires_at),DELETE ON sessions TO booking_tenant;
GRANT SELECT,INSERT,UPDATE,DELETE ON services,resources,service_resources,blocks,payment_methods TO booking_tenant;
GRANT SELECT,INSERT,UPDATE ON service_sessions,media_assets,bookings,reschedules,allocations,payment_proofs,
 refund_obligations,cancellation_requests TO booking_tenant;
GRANT SELECT,INSERT ON ledger,operator_evidence,session_resources,idempotency TO booking_tenant;
CREATE FUNCTION public.valid_operator(actor uuid, expected_role text, fingerprint text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS (SELECT FROM public.accounts a JOIN public.sessions s ON s.account_id=a.id
  WHERE a.tenant_id=public.booking_scope() AND a.id=actor AND a.role=expected_role AND a.active
    AND NOT a.must_change_password AND NOT a.password_setup_pending AND s.token_hash=fingerprint AND s.expires_at>now())
$$;
GRANT EXECUTE ON FUNCTION public.valid_operator(uuid,text,text) TO booking_tenant;

-- The public pool sees only security-barrier projections. A tenant UUID never
-- suffices to read a reservation. All related records require its exact digest.
GRANT EXECUTE ON FUNCTION public.resolve_private_booking(text) TO booking_public;
CREATE VIEW booking_api.tenants WITH (security_barrier=true) AS
 SELECT id,name,slug,timezone,publication,suspension,expires_at,config FROM public.tenants t
 WHERE suspension<>'blocked' AND ((publication<>'draft' AND slug=current_setting('booking.slug',true))
 OR EXISTS (SELECT FROM public.bookings b WHERE b.tenant_id=t.id AND b.private_token_hash=current_setting('booking.digest',true)));
CREATE FUNCTION booking_api.visible(t uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT t=public.booking_scope() AND EXISTS(SELECT FROM booking_api.tenants WHERE id=t)
$$;
CREATE FUNCTION booking_api.owns(t uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT booking_api.visible(t) AND EXISTS(SELECT FROM public.bookings WHERE tenant_id=t AND id=b
  AND private_token_hash=current_setting('booking.digest',true))
$$;
CREATE FUNCTION booking_api.lock_tenant(t uuid) RETURNS SETOF booking_api.tenants LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT booking_api.visible(t) OR t IS DISTINCT FROM public.booking_scope() THEN RAISE insufficient_privilege; END IF;
 PERFORM FROM public.tenants WHERE id=t FOR UPDATE;
 RETURN QUERY SELECT * FROM booking_api.tenants WHERE id=t;
END $$;
CREATE VIEW booking_api.services WITH (security_barrier=true) AS SELECT * FROM public.services WHERE active AND booking_api.visible(tenant_id);
CREATE VIEW booking_api.resources WITH (security_barrier=true) AS SELECT * FROM public.resources WHERE active AND booking_api.visible(tenant_id);
CREATE VIEW booking_api.service_resources WITH (security_barrier=true) AS SELECT * FROM public.service_resources WHERE booking_api.visible(tenant_id);
CREATE VIEW booking_api.service_sessions WITH (security_barrier=true) AS SELECT * FROM public.service_sessions WHERE active AND booking_api.visible(tenant_id);
CREATE VIEW booking_api.session_resources WITH (security_barrier=true) AS SELECT * FROM public.session_resources WHERE booking_api.visible(tenant_id);
CREATE VIEW booking_api.blocks WITH (security_barrier=true) AS SELECT tenant_id,resource_id,starts_at,ends_at FROM public.blocks WHERE booking_api.visible(tenant_id);
CREATE VIEW booking_api.payment_methods WITH (security_barrier=true) AS SELECT * FROM public.payment_methods WHERE active AND booking_api.visible(tenant_id);
CREATE VIEW booking_api.media_assets WITH (security_barrier=true) AS
 SELECT * FROM public.media_assets m WHERE booking_api.visible(tenant_id) AND
 ((purpose<>'qris' AND active) OR (purpose='qris' AND EXISTS (SELECT FROM public.bookings b
 WHERE b.tenant_id=m.tenant_id AND booking_api.owns(b.tenant_id,b.id) AND b.snapshot#>>'{method,details,qrAssetId}'=m.id::text)));
CREATE VIEW booking_api.bookings WITH (security_barrier=true) AS
 SELECT * FROM public.bookings WHERE booking_api.visible(tenant_id)
 AND private_token_hash=current_setting('booking.digest',true) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.new_bookings WITH (security_barrier=true) AS
 SELECT * FROM booking_api.bookings b WHERE source='public' AND operator_id IS NULL AND
 status IN ('held','confirmed','approval_pending') AND snapshot->>'termsAccepted'='true'
 AND EXISTS (SELECT FROM booking_api.tenants t WHERE t.id=b.tenant_id AND t.publication='live'
   AND t.suspension='none' AND t.expires_at>now()) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.occupied WITH (security_barrier=true) AS
 SELECT tenant_id,resource_id,session_id,starts_at,ends_at,quantity,active,
 CASE WHEN booking_api.owns(tenant_id,booking_id) THEN booking_id ELSE '00000000-0000-0000-0000-000000000000'::uuid END booking_id
 FROM public.allocations WHERE active AND booking_api.visible(tenant_id);
CREATE VIEW booking_api.allocations WITH (security_barrier=true) AS
 SELECT * FROM public.allocations WHERE booking_api.owns(tenant_id,booking_id) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.ledger WITH (security_barrier=true) AS
 SELECT tenant_id,booking_id,id,kind,amount,method,created_at,reference,evidence_id FROM public.ledger WHERE booking_api.owns(tenant_id,booking_id);
CREATE VIEW booking_api.payment_proofs WITH (security_barrier=true) AS
 SELECT tenant_id,booking_id,id,amount,status,reason,created_at,upload_key,content_sha,object_key
 FROM public.payment_proofs WHERE booking_api.owns(tenant_id,booking_id) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.cancellation_requests WITH (security_barrier=true) AS
 SELECT * FROM public.cancellation_requests WHERE booking_api.owns(tenant_id,booking_id) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.reschedules WITH (security_barrier=true) AS
 SELECT * FROM public.reschedules WHERE booking_api.owns(tenant_id,booking_id) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.refund_obligations WITH (security_barrier=true) AS
 SELECT * FROM public.refund_obligations WHERE booking_api.owns(tenant_id,booking_id) WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.idempotency WITH (security_barrier=true) AS
 SELECT * FROM public.idempotency WHERE booking_api.visible(tenant_id) AND key=current_setting('booking.request_key',true)
 AND (action='public_book' OR EXISTS (SELECT FROM booking_api.bookings b WHERE b.tenant_id=idempotency.tenant_id AND action='reschedule:'||b.id))
 WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.audit_events WITH (security_barrier=true) AS
 SELECT * FROM public.audit_events WHERE actor_id IS NULL AND booking_api.owns(tenant_id,entity_id)
 AND action IN ('booking_created','proof_submitted','cancelled','cancellation_requested','reschedule_requested','reschedule_approved','reschedule_expired')
 WITH CASCADED CHECK OPTION;
GRANT SELECT ON booking_api.tenants,booking_api.services,booking_api.resources,booking_api.service_resources,
 booking_api.service_sessions,booking_api.session_resources,booking_api.blocks,booking_api.payment_methods,booking_api.media_assets,
 booking_api.bookings,booking_api.occupied,booking_api.allocations,booking_api.ledger,booking_api.cancellation_requests,
 booking_api.reschedules,booking_api.refund_obligations,booking_api.idempotency TO booking_public;
GRANT SELECT(id,amount,status,reason,created_at,upload_key,content_sha,tenant_id,booking_id) ON booking_api.payment_proofs TO booking_public;
GRANT INSERT(tenant_id,id,service_id,status,starts_at,ends_at,hold_until,participants,total,upfront,snapshot,customer_name,
 phone,answers,source,operator_id,private_token_hash,checkin_token_hash) ON booking_api.new_bookings TO booking_public;
GRANT INSERT(tenant_id,booking_id,resource_id,session_id,reschedule_id,starts_at,ends_at,quantity),UPDATE(active,reschedule_id)
 ON booking_api.allocations TO booking_public;
GRANT INSERT(tenant_id,actor_id,action,entity_id,detail) ON booking_api.audit_events TO booking_public;
GRANT INSERT(tenant_id,action,key,request_hash,result) ON booking_api.idempotency TO booking_public;
GRANT DELETE ON public.media_assets TO booking_tenant;

-- Only pending requests can be submitted. Operator decisions and ledger entries
-- are never writable by the public role.
CREATE VIEW booking_api.pending_proofs WITH (security_barrier=true) AS
 SELECT * FROM booking_api.payment_proofs WHERE status='pending' WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.pending_cancellations WITH (security_barrier=true) AS
 SELECT * FROM booking_api.cancellation_requests WHERE state='pending' WITH CASCADED CHECK OPTION;
CREATE VIEW booking_api.pending_changes WITH (security_barrier=true) AS
 SELECT * FROM booking_api.reschedules WHERE state='pending' WITH CASCADED CHECK OPTION;
GRANT INSERT(tenant_id,booking_id,object_key,amount,status,content_sha,upload_key),SELECT(id) ON booking_api.pending_proofs TO booking_public;
GRANT INSERT(tenant_id,booking_id,reason,state),SELECT(id) ON booking_api.pending_cancellations TO booking_public;
GRANT INSERT(tenant_id,booking_id,starts_at,ends_at,total,hold_until,state,snapshot),SELECT ON booking_api.pending_changes TO booking_public;

CREATE FUNCTION booking_api.notify(kind text,t uuid,subject uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT (CASE kind
  WHEN 'booking.created' THEN EXISTS(SELECT FROM booking_api.bookings WHERE tenant_id=t AND id=subject AND source='public')
  WHEN 'booking.proof-ready' THEN EXISTS(SELECT FROM booking_api.pending_proofs WHERE tenant_id=t AND id=subject)
  WHEN 'booking.reschedule-requested' THEN EXISTS(SELECT FROM booking_api.pending_changes WHERE tenant_id=t AND id=subject)
  WHEN 'booking.cancellation-requested' THEN EXISTS(SELECT FROM booking_api.pending_cancellations WHERE tenant_id=t AND id=subject)
  ELSE false END) THEN RAISE insufficient_privilege; END IF;
 PERFORM public.enqueue_system_notification(kind,'tenant',t,subject::text);
END $$;

CREATE FUNCTION booking_api.mark_proof(t uuid,b uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 UPDATE booking_api.bookings SET status='proof_pending',hold_until=NULL,updated_at=now()
 WHERE tenant_id=t AND id=b AND status IN ('held','correction') AND hold_until>now()
  AND EXISTS(SELECT FROM booking_api.pending_proofs WHERE tenant_id=t AND booking_id=b);
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
END $$;
CREATE FUNCTION booking_api.refund_destination(t uuid,b uuid,destination jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 UPDATE booking_api.bookings SET snapshot=jsonb_set(snapshot,'{refundDestination}',destination,true),updated_at=now()
 WHERE tenant_id=t AND id=b AND snapshot->>'flowVersion' IS DISTINCT FROM '2'
 AND EXISTS(SELECT FROM booking_api.refund_obligations WHERE tenant_id=t AND booking_id=b AND state='due');
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
END $$;
CREATE FUNCTION booking_api.cancel_unpaid(t uuid,b uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 UPDATE booking_api.bookings SET status='cancelled',hold_until=NULL,updated_at=now()
 WHERE tenant_id=t AND id=b AND status IN ('held','proof_pending','approval_pending','correction','confirmed')
 AND snapshot#>>'{policy,cancellationEnabled}' IS DISTINCT FROM 'false'
 AND NOT EXISTS (SELECT FROM booking_api.ledger WHERE tenant_id=t AND booking_id=b AND kind='receipt')
 AND NOT EXISTS (SELECT FROM booking_api.payment_proofs WHERE tenant_id=t AND booking_id=b AND status IN ('pending','pending_scan'))
 AND NOT EXISTS (SELECT FROM booking_api.pending_cancellations WHERE tenant_id=t AND booking_id=b);
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 UPDATE booking_api.reschedules SET state='rejected',resolved_at=now() WHERE tenant_id=t AND booking_id=b AND state='pending';
 UPDATE booking_api.allocations SET active=false WHERE tenant_id=t AND booking_id=b;
END $$;

-- Only the historical self-service, no-surcharge flow can swap automatically.
CREATE FUNCTION booking_api.accept_legacy_change(t uuid,b uuid,r uuid,refund bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE proposal record;
BEGIN
 SELECT * INTO STRICT proposal FROM booking_api.pending_changes WHERE tenant_id=t AND booking_id=b
  AND id=r AND hold_until>now() AND snapshot->>'extra'='0';
 UPDATE booking_api.bookings SET starts_at=proposal.starts_at,ends_at=proposal.ends_at,total=proposal.total,
 upfront=(proposal.snapshot->>'upfront')::bigint,snapshot=jsonb_set(snapshot,'{allocations}',proposal.snapshot->'allocations'),updated_at=now()
 WHERE tenant_id=t AND id=b AND status='confirmed' AND starts_at>now()
 AND snapshot#>>'{policy,operatorOnlyReschedule}' IS DISTINCT FROM 'true'
 AND snapshot#>>'{policy,reschedule,enabled}'='true' AND snapshot#>>'{policy,reschedule,confirmation}'='auto'
 AND proposal.total<=total;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 UPDATE booking_api.allocations SET active=false WHERE tenant_id=t AND booking_id=b AND reschedule_id IS NULL;
 UPDATE booking_api.allocations SET reschedule_id=NULL WHERE tenant_id=t AND booking_id=b AND reschedule_id=r AND active;
 UPDATE booking_api.reschedules SET state='approved',resolved_at=now() WHERE tenant_id=t AND id=r;
 IF refund>0 THEN
  IF refund+proposal.total > (SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END),0)
    FROM booking_api.ledger WHERE tenant_id=t AND booking_id=b)
    -(SELECT coalesce(sum(amount),0) FROM booking_api.refund_obligations WHERE tenant_id=t AND booking_id=b AND state='due')
  THEN RAISE insufficient_privilege; END IF;
  INSERT INTO public.refund_obligations(tenant_id,booking_id,amount,state,reason)
    VALUES(t,b,refund,'due','Selisih perubahan jadwal');
 END IF;
END $$;
REVOKE UPDATE(active,reschedule_id) ON booking_api.allocations FROM booking_public;

-- Expiry must consider all competing holds, without exposing their owners.
-- Both paths call this under the tenant lock. No arbitrary status or clock input.
CREATE FUNCTION public.expire_booking_holds(t uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE item record;
BEGIN
 IF t IS NULL OR t IS DISTINCT FROM public.booking_scope()
    OR (session_user='booking_public' AND booking_api.visible(t) IS NOT TRUE) THEN
   RAISE insufficient_privilege;
 END IF;
 PERFORM FROM public.tenants WHERE id=t FOR UPDATE;
 FOR item IN UPDATE public.reschedules SET state='expired',resolved_at=now()
  WHERE tenant_id=t AND state='pending' AND hold_until<=now() RETURNING id,booking_id LOOP
   UPDATE public.allocations SET active=false WHERE tenant_id=t AND reschedule_id=item.id;
   INSERT INTO public.audit_events(tenant_id,action,entity_id) VALUES(t,'reschedule_expired',item.booking_id);
 END LOOP;
 FOR item IN UPDATE public.bookings b SET status='expired',updated_at=now()
  WHERE tenant_id=t AND status IN ('held','approval_pending','correction') AND hold_until<=now()
  AND NOT EXISTS(SELECT FROM public.ledger l WHERE l.tenant_id=t AND l.booking_id=b.id AND l.kind='receipt')
  AND NOT EXISTS(SELECT FROM public.payment_proofs p WHERE p.tenant_id=t AND p.booking_id=b.id AND p.status IN ('pending_scan','pending'))
  RETURNING id,snapshot LOOP
   UPDATE public.allocations SET active=false WHERE tenant_id=t AND booking_id=item.id;
   IF item.snapshot->'flowVersion'='2'::jsonb THEN
    UPDATE public.cancellation_requests SET state='rejected',resolved_at=now() WHERE tenant_id=t AND booking_id=item.id AND state='pending';
   END IF;
   INSERT INTO public.audit_events(tenant_id,action,entity_id) VALUES(t,'expired',item.id);
 END LOOP;
 FOR item IN UPDATE public.bookings SET status='expired',hold_until=NULL,updated_at=now()
  WHERE tenant_id=t AND snapshot->>'flowVersion'='2' AND status IN ('held','correction','proof_pending','approval_pending')
  AND starts_at<=now() RETURNING id LOOP
   UPDATE public.allocations SET active=false WHERE tenant_id=t AND booking_id=item.id;
   UPDATE public.cancellation_requests SET state='rejected',resolved_at=now() WHERE tenant_id=t AND booking_id=item.id AND state='pending';
   INSERT INTO public.refund_obligations(tenant_id,booking_id,amount,state,reason)
    SELECT t,item.id,net-due,'due','Reservasi kedaluwarsa' FROM
     (SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END),0) net FROM public.ledger WHERE tenant_id=t AND booking_id=item.id) l,
     (SELECT coalesce(sum(amount),0) due FROM public.refund_obligations WHERE tenant_id=t AND booking_id=item.id AND state='due') o WHERE net>due;
   INSERT INTO public.audit_events(tenant_id,action,entity_id,detail) VALUES(t,'expired',item.id,'{"reason":"Jadwal terlewati"}');
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.expire_booking_holds(uuid) TO booking_tenant,booking_public;
GRANT EXECUTE ON FUNCTION booking_api.visible(uuid),booking_api.owns(uuid,uuid),booking_api.lock_tenant(uuid),
 booking_api.notify(text,uuid,uuid),booking_api.mark_proof(uuid,uuid),booking_api.refund_destination(uuid,uuid,jsonb),
 booking_api.cancel_unpaid(uuid,uuid),booking_api.accept_legacy_change(uuid,uuid,uuid,bigint) TO booking_public;
CREATE VIEW public.occupied WITH (security_invoker=true) AS
 SELECT tenant_id,booking_id,resource_id,session_id,starts_at,ends_at,quantity,active FROM public.allocations WHERE active;
GRANT SELECT ON public.occupied TO booking_tenant;

-- Platform administrators need counts to refuse unsafe suspension, never
-- booking, customer, payment or proof rows.
CREATE FUNCTION public.suspension_impact(t uuid)
 RETURNS TABLE(reservations int,proofs int,refunds int,unpaid int)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF t IS NULL OR t IS DISTINCT FROM public.booking_scope() THEN RAISE insufficient_privilege; END IF;
 PERFORM public.expire_booking_holds(t);
 RETURN QUERY SELECT
  (SELECT count(*)::int FROM public.bookings WHERE tenant_id=t AND status IN ('held','proof_pending','approval_pending','correction','confirmed','checked_in')),
  (SELECT count(*)::int FROM public.payment_proofs WHERE tenant_id=t AND status IN ('pending_scan','pending')),
  (SELECT count(*)::int FROM public.refund_obligations WHERE tenant_id=t AND state='due'),
  (SELECT count(*)::int FROM public.bookings b WHERE b.tenant_id=t AND b.status='completed' AND b.total>
    coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount ELSE -l.amount END) FROM public.ledger l WHERE l.tenant_id=t AND l.booking_id=b.id),0));
END $$;
GRANT EXECUTE ON FUNCTION public.suspension_impact(uuid) TO booking_control;
