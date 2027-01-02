BEGIN;
SET LOCAL ROLE order_control;
DO $$
DECLARE outlet uuid; owner_id uuid; duplicate uuid; starts timestamptz := date_trunc('milliseconds',clock_timestamp());
BEGIN
 IF (SELECT enabled FROM signup_settings WHERE singleton) THEN
  RAISE EXCEPTION 'Registration must be disabled initially';
 END IF;
 INSERT INTO outlets(name,slug,subscription_end) VALUES('Synthetic trial','synthetic-trial',starts+interval '30 days') RETURNING id INTO outlet;
 INSERT INTO accounts(tenant_id,username,password_hash,role,must_change_password,email_verified_at)
 VALUES(outlet,'trial@example.test','synthetic-hash','OWNER',false,starts) RETURNING id INTO owner_id;
 UPDATE accounts SET username='changed@example.test' WHERE id=owner_id;
 IF NOT EXISTS(SELECT 1 FROM signup_seen_emails WHERE email_hash=encode(sha256(
  convert_to('signup-trial','UTF8')||decode('00','hex')||convert_to('order','UTF8')||
  decode('00','hex')||convert_to('trial@example.test','UTF8')),'hex')) THEN
  RAISE EXCEPTION 'Previously used email was forgotten';
 END IF;
 INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(repeat('a',64),owner_id,starts+interval '1 day');
 INSERT INTO outlets(name,slug,subscription_end) VALUES('Collision','synthetic-trial',starts+interval '30 days')
 ON CONFLICT (slug) DO NOTHING RETURNING id INTO duplicate;
 IF duplicate IS NOT NULL THEN RAISE EXCEPTION 'Slug collision was not rejected'; END IF;
 BEGIN
  INSERT INTO outlets(name,slug,subscription_end) VALUES('Rolled back','synthetic-rollback',starts+interval '30 days') RETURNING id INTO duplicate;
  INSERT INTO accounts(tenant_id,username,password_hash,role,must_change_password)
  VALUES(duplicate,'changed@example.test','synthetic-hash','OWNER',false);
  RAISE EXCEPTION 'Duplicate email was accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM outlets WHERE slug='synthetic-rollback') THEN
  RAISE EXCEPTION 'Failed signup left an outlet behind';
 END IF;
 INSERT INTO signup_trials(email_hash,tenant_id,started_at,ends_at)
 VALUES(repeat('b',64),outlet,starts,starts+interval '30 days');
 INSERT INTO signup_verifications(email_hash,proof_hash,expires_at)
 VALUES(repeat('c',64),repeat('d',64),starts+interval '10 minutes');
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('a',64)) WHERE account_id=owner_id AND entitled AND role='OWNER') THEN
  RAISE EXCEPTION 'Trial owner session must be entitled';
 END IF;
 IF EXISTS(SELECT 1 FROM subscriptions WHERE tenant_id=outlet) THEN
  RAISE EXCEPTION 'Trial must not create paid revenue';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM signup_trials t JOIN outlets o ON o.id=t.tenant_id
  WHERE t.tenant_id=outlet AND t.ends_at=o.subscription_end AND t.ends_at-t.started_at=interval '30 days') THEN
  RAISE EXCEPTION 'Trial expiry mismatch';
 END IF;
 UPDATE outlets SET subscription_end=starts-interval '1 second' WHERE id=outlet;
 IF NOT EXISTS(SELECT 1 FROM principal(repeat('a',64)) WHERE account_id=owner_id AND NOT entitled) THEN
  RAISE EXCEPTION 'Expired trial owner must retain read-only access';
 END IF;
 BEGIN
  INSERT INTO signup_trials(email_hash,tenant_id,started_at,ends_at)
  VALUES(repeat('b',64),outlet,starts,starts+interval '30 days');
  RAISE EXCEPTION 'Trial claim reused';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('order_tenant','signup_trials','SELECT') OR
    has_table_privilege('order_tenant','signup_settings','UPDATE') OR
    has_table_privilege('order_tenant','signup_verifications','SELECT') OR
    has_table_privilege('order_tenant','signup_seen_emails','SELECT') THEN
  RAISE EXCEPTION 'Tenant must not access signup control tables';
 END IF;
END $$;
ROLLBACK;
