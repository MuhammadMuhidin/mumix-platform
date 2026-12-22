// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { error as logError } from 'node:console';
import { randomUUID } from 'node:crypto';
import { env as runtimeEnv } from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import { createMailer, normalizeEmail, retryDelay } from './index.mjs';
import { renderSystemNotification } from './notification.mjs';

const terminal = "status IN ('accepted','failed','expired')";
const clearClaim = 'claim_id=NULL, lease_until=NULL, updated_at=clock_timestamp()';

// No SMTP call runs in a database transaction. A lost lease after acceptance may
// cause redelivery; the stable Message-ID mitigates, but cannot eliminate, this.
/** @param {{product: import('./index.mjs').Product, transaction: (fn: (tx: any) => Promise<any>) => Promise<any>, query: (tx: any, sql: string, values: any[]) => Promise<any[]>, createTransport: import('./index.mjs').CreateTransport, env?: NodeJS.ProcessEnv, validateJob?: (job: any) => Promise<boolean>, resolveDetails?: (job: any) => Promise<any>, reportFailure?: () => void}} options */
/** @param {{product: import('./index.mjs').Product, transaction: (fn: (tx: any) => Promise<any>) => Promise<any>, query: (tx: any, sql: string, values: any[]) => Promise<any[]>, createTransport: import('./index.mjs').CreateTransport, env?: NodeJS.ProcessEnv, validateJob?: (job: any) => Promise<boolean>, resolveDetails?: (job: any) => Promise<string[] | null>, reportFailure?: () => void}} options */
export function createNotificationWorker(options) {
  const { product,transaction,query,createTransport,env=runtimeEnv,
    validateJob,resolveDetails,reportFailure=()=>logError('[notification] Pemrosesan antrean gagal.') }=options;
  async function claim() {
    return transaction(async tx => {
      await query(tx, "DELETE FROM notification_outbox WHERE key IN (SELECT key FROM notification_outbox WHERE " +
        terminal + " AND updated_at < now()-interval '30 days' LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING key", []);
      await query(tx, "UPDATE notification_outbox SET status='expired'," + clearClaim +
        " WHERE key IN (SELECT key FROM notification_outbox WHERE status IN ('queued','processing') AND valid_until<=now() AND (lease_until IS NULL OR lease_until<=now()) LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING key", []);
      await query(tx, "UPDATE notification_outbox SET status='failed'," + clearClaim +
        " WHERE key IN (SELECT key FROM notification_outbox WHERE status='processing' AND attempts>=4 AND lease_until<=now() LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING key", []);
      // Serialize the quota decision across replicas of this product.
      const [lock] = await query(tx, "SELECT pg_try_advisory_xact_lock(41369271) AS acquired", []);
      if (!lock?.acquired) return null;
      await query(tx,"DELETE FROM notification_send_budget WHERE day<(now() AT TIME ZONE 'Asia/Jakarta')::date-30 RETURNING day",[]);
      const [budget] = await query(tx,"SELECT attempts AS used FROM notification_send_budget WHERE day=(now() AT TIME ZONE 'Asia/Jakarta')::date",[]);
      // Seed only future reminders for currently active subscriptions; never replay
      // historical activation or expired notices when the feature is first deployed.
      await query(tx,"SELECT schedule_subscription_notifications(r.tenant_id,r.deadline)::text FROM notification_recipients r WHERE r.subscription_state='active' AND r.enabled AND r.deadline>now() AND NOT EXISTS(SELECT 1 FROM notification_outbox o WHERE o.scope='tenant' AND o.scope_id=r.tenant_id AND o.kind='subscription.expired' AND o.deadline=r.deadline) ORDER BY r.tenant_id LIMIT 50",[]);
      const used=Number(budget?.used??0);
      if (used >= 60) return null;
      const [job] = await query(tx, "WITH candidate AS (SELECT key FROM notification_outbox WHERE " +
        "valid_until>now() AND attempts<4 AND ($2::int<50 OR priority=0) AND ((status='queued' AND attempt_at<=now()) OR (status='processing' AND lease_until<=now())) " +
        "AND NOT EXISTS(SELECT 1 FROM customer_password_outbox WHERE status IN ('queued','processing') AND attempt_at<=now()) " +
        "AND NOT EXISTS(SELECT 1 FROM customer_email_change_notices WHERE status IN ('queued','processing') AND attempt_at<=now()) " +
        "ORDER BY priority,attempt_at,key LIMIT 1 FOR UPDATE SKIP LOCKED) " +
        "UPDATE notification_outbox o SET status='processing',attempts=attempts+1,claim_id=$1::uuid,lease_until=now()+interval '2 minutes',last_attempt_at=now(),updated_at=now() FROM candidate c WHERE o.key=c.key RETURNING o.*", [randomUUID(),used]);
      if (job) await query(tx,"INSERT INTO notification_send_budget(day,attempts) VALUES((now() AT TIME ZONE 'Asia/Jakarta')::date,1) ON CONFLICT(day) DO UPDATE SET attempts=notification_send_budget.attempts+1 RETURNING day",[]);
      return job ?? null;
    });
  }

  async function recipient(job) {
    return transaction(async tx => {
      const [row] = await query(tx, "SELECT r.email,r.enabled,r.deadline,r.subscription_state FROM notification_recipients r " +
        "JOIN notification_outbox o ON ((o.scope='account' AND r.account_id=o.scope_id) OR (o.scope='tenant' AND r.tenant_id=o.scope_id)) " +
        "WHERE o.key=$1 AND o.claim_id=$2::uuid AND o.lease_until>now() AND o.valid_until>now()", [job.key,job.claim_id]);
      if (!row) return null;
      if (job.kind === 'account.deactivated') {
        if (row.enabled) return null;
      } else if (job.kind === 'account.reactivated' ? !row.enabled :
        !job.kind.startsWith('account.') && !row.enabled) return null;
      if (job.kind.startsWith('invitation.reminder-') && (!job.deadline || +new Date(job.deadline) <= Date.now())) return null;
      if (job.kind.startsWith('subscription.')) {
        const kind = job.kind;
        if (kind === 'subscription.revoked') {
          if (row.subscription_state !== 'revoked') return null;
        } else {
          if (!row.deadline || !job.deadline || +new Date(row.deadline) !== +new Date(job.deadline)) return null;
          if (kind === 'subscription.expired' ? row.subscription_state !== 'expired' : row.subscription_state !== 'active') return null;
        }
      }
      try { return normalizeEmail(row.email); } catch { return null; }
    });
  }

  async function finish(job, status, delay = 0) {
    await transaction(tx => query(tx, "UPDATE notification_outbox SET status=$3,attempt_at=now()+($4::int*interval '1 millisecond')," + clearClaim +
      " WHERE key=$1 AND claim_id=$2::uuid AND status='processing' RETURNING key", [job.key,job.claim_id,status,delay]));
  }

  async function deliverNext(mailer) {
    const job = await claim();
    if (!job) return false;
    let relevant;
    try { relevant = !validateJob || await validateJob(job); }
    catch {
      const delay = retryDelay(Number(job.attempts),{code:'ECONNECTION'});
      await finish(job,delay === null ? 'failed' : 'queued',delay ?? 0);
      return true;
    }
    if (!relevant) { await finish(job,'expired'); return true; }
    const to=await recipient(job);
    if (!to) { await finish(job,'expired'); return true; }
    let failed = false;
    let failure;
    let details = null;
    try { if (resolveDetails) details = await resolveDetails(job); } catch { details = null; }
    try {
      await mailer.send(renderSystemNotification(product,job.kind,{to,key:job.key,deadline:job.deadline && job.kind!=='subscription.revoked' ? new Date(job.deadline) : undefined,details:details||undefined}));
    } catch (error) { failed = true; failure = error; }
    if (failed) {
      const delay = retryDelay(Number(job.attempts), failure);
      await finish(job, delay === null ? 'failed' : 'queued', delay ?? 0);
    } else {
      await finish(job, 'accepted');
    }
    return true;
  }

  let active = false;
  function startWorker() {
    if (!env.SMTP_HOST && !env.SMTP_PASSWORD) return async () => {};
    if (active) throw new Error('NOTIFICATION_WORKER_ALREADY_STARTED');
    active = true;

    let timer;
    let pending;
    let mailer;
    let stopping;
    let failed = false;
    const tick = () => {
      pending = Promise.resolve().then(async () => {
        mailer ??= createMailer(createTransport, env, product);
        await deliverNext(mailer);
        failed = false;
      }).catch(() => {
        if (!failed) reportFailure();
        failed = true;
      }).finally(() => {
        if (!stopping) timer = setTimeout(tick, 30_000).unref();
      });
    };
    timer = setTimeout(tick, 30_000).unref();

    return () => {
      if (!stopping) {
        clearTimeout(timer);
        stopping = Promise.resolve(pending)
          .finally(() => mailer?.close())
          .finally(() => { active = false; });
      }
      return stopping;
    };
  }
  return { deliverNext, startWorker };
}
