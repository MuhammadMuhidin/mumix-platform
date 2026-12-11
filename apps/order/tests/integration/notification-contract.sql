BEGIN;
SET LOCAL ROLE order_control;
DO $notification_test$
DECLARE outlet uuid; owner_id uuid; old_end timestamptz;
BEGIN
 INSERT INTO outlets(slug,name,subscription_end) VALUES('notification-contract','Notification fixture','epoch') RETURNING id INTO outlet;
 INSERT INTO accounts(tenant_id,username,password_hash,role,must_change_password)
 VALUES(outlet,'notification@example.test','fixture','OWNER',false) RETURNING id INTO owner_id;
 UPDATE outlets SET subscription_end=now()+interval '30 days' WHERE id=outlet RETURNING subscription_end INTO old_end;
 IF (SELECT count(*) FROM notification_outbox WHERE scope_id=outlet AND kind='subscription.activated')<>1 THEN
  RAISE EXCEPTION 'Activation must enqueue once';
 END IF;
 IF (SELECT count(*) FROM notification_outbox WHERE scope_id=outlet AND notification_outbox.deadline=old_end AND kind IN ('subscription.reminder-7','subscription.reminder-1','subscription.expired'))<>3 THEN
  RAISE EXCEPTION 'Subscription reminders and expiry must be scheduled';
 END IF;
 UPDATE outlets SET subscription_end=subscription_end+interval '30 days' WHERE id=outlet;
 IF (SELECT count(*) FROM notification_outbox o WHERE scope_id=outlet AND o.deadline=old_end AND kind IN ('subscription.reminder-7','subscription.reminder-1','subscription.expired') AND status='expired')<>3 THEN
  RAISE EXCEPTION 'Renewal must invalidate the old scheduled jobs';
 END IF;
 UPDATE outlets SET enabled=false WHERE id=outlet;
 UPDATE outlets SET enabled=false WHERE id=outlet;
 UPDATE outlets SET enabled=true WHERE id=outlet;
 IF (SELECT count(*) FROM notification_outbox WHERE scope_id=outlet AND kind='account.deactivated')<>1 OR
    (SELECT count(*) FROM notification_outbox WHERE scope_id=outlet AND kind='account.reactivated')<>1 THEN
  RAISE EXCEPTION 'Status events must reflect transitions only';
 END IF;
 UPDATE accounts SET password_updated_at=clock_timestamp() WHERE id=owner_id;
 IF (SELECT count(*) FROM notification_outbox WHERE scope_id=owner_id AND kind='account.password-updated')<>1 THEN
  RAISE EXCEPTION 'Password change must enqueue';
 END IF;
 IF has_table_privilege('order_tenant','notification_outbox','SELECT') OR has_table_privilege('order_tenant','notification_outbox','INSERT') THEN
  RAISE EXCEPTION 'Tenant must not access notification outbox';
 END IF;
END;
$notification_test$;
ROLLBACK;
