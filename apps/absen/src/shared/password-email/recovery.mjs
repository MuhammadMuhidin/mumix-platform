// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { Buffer } from 'node:buffer';
import { error as reportError } from 'node:console';
import { createHmac, randomInt, randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { env as runtimeEnv } from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { setTimeout as wait } from 'node:timers/promises';
import { URL } from 'node:url';
import { createMailer, hashToken, issueToken, normalizeEmail, openToken, retryDelay, sealToken } from './index.mjs';
import { renderPasswordEmail, renderEmailChangeNotice } from './message.mjs';

export { normalizeEmail } from './index.mjs';

export const deliveryStatusLabels = Object.freeze({
  queued: 'Menunggu pengiriman',
  processing: 'Sedang diproses',
  accepted: 'Diterima server email',
  failed: 'Pengiriman gagal',
  expired: 'Kedaluwarsa',
});

// Delivery is transport history; password completion comes from the token, not SMTP.
export function passwordStatusLabel(delivery, setupPending, updated = false) {
  const current = setupPending ? 'Belum diatur' : updated ? 'Kata sandi diperbarui' : 'Sudah diatur';
  if (!delivery) return current;
  if (delivery.status === 'completed') return delivery.purpose === 'reset' ? 'Kata sandi diperbarui' : current;
  if (pendingDelivery(delivery)) return delivery.purpose === 'setup' ? 'Menunggu pengaturan' : 'Menunggu reset';
  return current;
}

export const emailChangeStatusLabels = Object.freeze({
  pending: 'Menunggu konfirmasi',
  confirmed: 'Berhasil dikonfirmasi',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
});

export function pendingDelivery(delivery) {
  return ['queued', 'processing', 'accepted'].includes(delivery?.status);
}

export function canResendReset(delivery) {
  return delivery?.purpose === 'reset' && delivery.status !== 'completed';
}

export function validPassword(value) {
  return typeof value === 'string' && value.length >= 15 && value.length <= 128;
}

// Prisma's SQL tag uses ordered bindings. Keep these values out of the query text.
export function bindQueryParameters(statement, values) {
  const strings = statement.split(/\$\d+/);
  const parameters = Array.from(statement.matchAll(/\$(\d+)/g), ([, index]) => values[Number(index) - 1]);
  return { strings, parameters };
}

function trustedLink(origin, path, purpose, token) {
  const base = new URL(origin);
  if (base.origin !== origin || (base.protocol !== 'https:' &&
    !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)))) {
    throw new Error('INVALID_RECOVERY_ORIGIN');
  }
  const link = new URL(path, base);
  if (link.origin !== base.origin || link.search || link.hash) throw new Error('INVALID_RECOVERY_PATH');
  link.searchParams.set('tujuan', purpose);
  link.hash = token;
  return link.href;
}

function outboxKey(env) {
  const key = env.SMTP_OUTBOX_KEY;
  if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) throw new Error('INVALID_OUTBOX_KEY');
  return key;
}

const clearJob = "payload = NULL, lease_until = NULL, claim_id = NULL, updated_at = clock_timestamp()";
const processable = "o.status IN ('queued', 'processing')";
const activeToken = 't.consumed_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > clock_timestamp()';

export function createRecovery(options) {
  const {
    product, origin, passwordPath, transaction, query, findAccount, passwordAllowed, hashPassword, updatePassword,
    emailChange, createTransport, env = runtimeEnv, reportWorkerFailure = () => reportError('[password-email] Pemrosesan antrean gagal.'),
  } = options;

  async function throttle(tx, scope, subject, max, seconds) {
    const key = createHmac('sha256', Buffer.from(outboxKey(env), 'hex')).update(scope + '\0' + subject).digest('hex');
    const [row] = await query(tx, `
      INSERT INTO customer_password_rate_limits (key, hits, expires_at)
      VALUES ($1, 1, clock_timestamp() + ($3::int * interval '1 second'))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN customer_password_rate_limits.expires_at <= clock_timestamp() THEN 1
                    ELSE customer_password_rate_limits.hits + 1 END,
        expires_at = CASE WHEN customer_password_rate_limits.expires_at <= clock_timestamp() THEN EXCLUDED.expires_at
                          ELSE customer_password_rate_limits.expires_at END
      WHERE customer_password_rate_limits.expires_at <= clock_timestamp()
         OR customer_password_rate_limits.hits < $2::int
      RETURNING key`, [key, max, seconds]);
    return Boolean(row);
  }

  async function revoke(tx, accountId) {
    await revokeLinks(tx, accountId, false);
  }

  async function revokeLinks(tx, accountId, emailChangeOnly) {
    await query(tx, `
      WITH revoked AS (
        UPDATE customer_password_tokens SET revoked_at = clock_timestamp()
        WHERE account_id = $1::uuid AND consumed_at IS NULL AND revoked_at IS NULL
          AND (purpose = 'email-change') = $2::boolean
        RETURNING id
      )
      UPDATE customer_password_outbox o SET status = 'expired', ${clearJob}
      FROM revoked r WHERE o.id = r.id AND ${processable}
      RETURNING o.id`, [accountId, String(emailChangeOnly)]);
  }

  async function issue(tx, account, purpose) {
    if (purpose !== (account.setupPending ? 'setup' : 'reset')) return false;
    const email = normalizeEmail(account.email);
    trustedLink(origin(), passwordPath, purpose, '');
    const [recent] = await query(tx, `
      SELECT id FROM customer_password_tokens
      WHERE account_id = $1::uuid AND issued_at > clock_timestamp() - interval '60 seconds'
      AND purpose <> 'email-change' AND consumed_at IS NULL AND revoked_at IS NULL ORDER BY issued_at DESC LIMIT 1`, [account.id]);
    if (recent) return false;
    await revoke(tx, account.id);
    await enqueue(tx, account, email, purpose);
    return true;
  }

  async function enqueue(tx, account, email, purpose) {
    const key = outboxKey(env);
    const [clock] = await query(tx, 'SELECT clock_timestamp() AS now', []);
    const now = new Date(clock.now);
    const { token, tokenHash, expiresAt } = issueToken(purpose, now);
    const jobId = randomUUID();
    const payload = sealToken(token, key, { product, jobId, accountId: account.id, email, purpose, expiresAt });
    await query(tx, `
      WITH inserted AS (
        INSERT INTO customer_password_tokens (id, account_id, token_hash, purpose, issued_at, expires_at, previous_identity, target_email)
        VALUES ($1::uuid, $2::uuid, $3, $4, $5::timestamptz, $6::timestamptz,
          CASE WHEN $4 = 'email-change' THEN $8::text END,
          CASE WHEN $4 = 'email-change' THEN $9::text END)
        RETURNING id, issued_at
      )
      INSERT INTO customer_password_outbox (id, payload, status, attempt_at, updated_at)
      SELECT id, $7, 'queued', issued_at, issued_at FROM inserted
      RETURNING id`, [jobId, account.id, tokenHash, purpose, now, expiresAt, payload, account.email, email]);
  }

  async function lockDestination(tx, email) {
    await query(tx, 'SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended($1, 1687502193))', [email]);
  }

  async function requestEmailChange(tx, account, action, target) {
    const existing = await emailStatus(tx, account.id);
    if (action === 'cancel') {
      if (existing?.status !== 'pending') return false;
      await revokeLinks(tx, account.id, true);
      return true;
    }
    if (action === 'request' && existing?.status === 'pending') return false;
    if (action === 'resend' && !['pending', 'expired'].includes(existing?.status)) return false;
    const email = normalizeEmail(action === 'resend' ? existing.email : target);
    if (email === account.email) return false;
    await lockDestination(tx, email);
    const [reserved] = await query(tx, `
      SELECT id FROM customer_password_tokens t WHERE purpose='email-change'
        AND target_email=$1 AND account_id<>$2::uuid AND (${activeToken}) LIMIT 1`, [email, account.id]);
    if (reserved || await emailChange.inUse(tx, email)) return false;
    if (!(await throttle(tx, 'email-change-account', account.id, 5, 1800))) return false;
    trustedLink(origin(), emailChange.path, 'email-change', '');
    await revokeLinks(tx, account.id, true);
    await enqueue(tx, account, email, 'email-change');
    if (action === 'request') {
      let previousEmail;
      try { previousEmail = normalizeEmail(account.email); } catch { /* Legacy usernames have no mailbox. */ }
      if (previousEmail) await queueEmailChangeNotice(tx, account.id, previousEmail);
    }
    return true;
  }

  async function confirmEmailChange(token, ip) {
    if (!(await transaction(tx => throttle(tx, 'email-confirm-ip', ip, 30, 900)))) return 'rate_limited';
    let tokenHash;
    try { tokenHash = hashToken(token); } catch { return 'invalid'; }
    try {
      return await transaction(async tx => {
        const [candidate] = await query(tx, `
          SELECT account_id FROM customer_password_tokens
          WHERE token_hash=$1 AND purpose='email-change' AND consumed_at IS NULL AND revoked_at IS NULL`, [tokenHash]);
        if (!candidate) return 'invalid';
        const account = await emailChange.findAccount(tx, candidate.account_id);
        if (!account) return 'invalid';
        const [row] = await query(tx, `
          SELECT id, previous_identity, target_email, expires_at<=clock_timestamp() AS expired
          FROM customer_password_tokens WHERE token_hash=$1 AND purpose='email-change'
          AND consumed_at IS NULL AND revoked_at IS NULL FOR UPDATE`, [tokenHash]);
        if (!row || account.email !== row.previous_identity) return 'invalid';
        if (row.expired) return 'expired';
        await lockDestination(tx, row.target_email);
        if (await emailChange.inUse(tx, row.target_email)) return 'conflict';
        const [consumed] = await query(tx, `
          UPDATE customer_password_tokens SET consumed_at=clock_timestamp()
          WHERE id=$1::uuid AND expires_at>clock_timestamp() RETURNING id`, [row.id]);
        if (!consumed) return 'expired';
        await emailChange.update(tx, account, row.target_email);
        await revoke(tx, account.id);
        if (account.setupPending) await enqueue(tx, account, row.target_email, 'setup');
        await query(tx, `UPDATE customer_password_outbox o SET status='expired', ${clearJob}
          WHERE o.id=$1::uuid AND ${processable} RETURNING o.id`, [row.id]);
        return account.setupPending ? 'setup_required' : 'changed';
      });
    } catch (error) {
      if (error?.code === '23505' || error?.code === 'P2002') return 'conflict';
      throw error;
    }
  }

  async function emailStatuses(tx, accountIds) {
    if (!accountIds.length) return new Map();
    const rows = await query(tx, `
      SELECT DISTINCT ON (t.account_id) t.account_id, t.target_email, o.status AS smtp_status,
        CASE WHEN t.consumed_at IS NOT NULL THEN 'confirmed'
             WHEN t.revoked_at IS NOT NULL THEN 'cancelled'
             WHEN t.expires_at<=clock_timestamp() THEN 'expired'
             ELSE 'pending' END AS status
      FROM customer_password_tokens t JOIN customer_password_outbox o ON o.id=t.id
      WHERE t.purpose='email-change' AND t.account_id IN (SELECT jsonb_array_elements_text($1::jsonb)::uuid)
      ORDER BY t.account_id,t.issued_at DESC,t.id DESC`, [JSON.stringify(accountIds)]);
    return new Map(rows.map(row => [row.account_id, { email: row.target_email, status: row.status, smtpStatus: row.smtp_status }]));
  }

  async function emailStatus(tx, accountId) {
    return (await emailStatuses(tx, [accountId])).get(accountId) ?? null;
  }

  async function cancelEmailChange(tx, accountId) {
    await revokeLinks(tx, accountId, true);
  }

  // Independent of password tokens: replacing or consuming a setup link must not cancel the security notice.
  function noticeContext(id, accountId) {
    return Buffer.from(JSON.stringify([product, 'email-change', id, accountId]));
  }

  async function queueEmailChangeNotice(tx, accountId, previousEmail) {
    const email = normalizeEmail(previousEmail);
    const id = randomUUID();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(outboxKey(env), 'hex'), iv, { authTagLength: 16 });
    cipher.setAAD(noticeContext(id, accountId));
    const encrypted = Buffer.concat([cipher.update(email, 'utf8'), cipher.final()]);
    const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
    await query(tx, `INSERT INTO customer_email_change_notices(id, account_id, payload)
      VALUES ($1::uuid, $2::uuid, $3) RETURNING id`, [id, accountId, payload]);
  }

  async function deliverNoticeNext(mailer) {
    const claimId = randomUUID();
    const job = await transaction(async tx => {
      await query(tx, `
        WITH stale AS (
          SELECT id FROM customer_email_change_notices
          WHERE status IN ('queued','processing') AND
            (expires_at <= clock_timestamp() OR (status='processing' AND attempts=4 AND lease_until<=clock_timestamp()))
          LIMIT 100 FOR UPDATE SKIP LOCKED
        )
        UPDATE customer_email_change_notices n SET status=CASE WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE 'failed' END,
          ${clearJob} FROM stale s WHERE n.id=s.id RETURNING n.id`, []);
      await query(tx, `DELETE FROM customer_email_change_notices WHERE id IN (
        SELECT id FROM customer_email_change_notices WHERE status IN ('accepted','failed','expired')
          AND updated_at < clock_timestamp()-interval '30 days' LIMIT 100 FOR UPDATE SKIP LOCKED
        ) RETURNING id`, []);
      const [row] = await query(tx, `
        WITH candidate AS (
          SELECT id FROM customer_email_change_notices WHERE expires_at>clock_timestamp() AND attempts<4
            AND ((status='queued' AND attempt_at<=clock_timestamp()) OR (status='processing' AND lease_until<=clock_timestamp()))
          ORDER BY attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
        )
        UPDATE customer_email_change_notices n SET status='processing', attempts=attempts+1,
          lease_until=clock_timestamp()+interval '2 minutes', claim_id=$1::uuid, updated_at=clock_timestamp()
        FROM candidate c WHERE n.id=c.id RETURNING n.id,n.account_id,n.attempts,n.payload`, [claimId]);
      return row;
    });
    if (!job) return false;
    let status = 'failed', delay = null;
    try {
      const data = Buffer.from(job.payload, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', Buffer.from(outboxKey(env), 'hex'), data.subarray(0, 12), { authTagLength: 16 });
      decipher.setAAD(noticeContext(job.id, job.account_id));
      decipher.setAuthTag(data.subarray(12, 28));
      const email = normalizeEmail(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8'));
      await mailer.send(renderEmailChangeNotice(product, { to: email, messageId: '<' + job.id + '@mumix.biz.id>' }));
      status = 'accepted';
    } catch (error) {
      delay = retryDelay(job.attempts, error);
      status = delay === null ? 'failed' : 'queued';
    }
    await transaction(async tx => {
      const assignment = delay === null ? clearJob :
        "lease_until = NULL, claim_id = NULL, updated_at = clock_timestamp(), attempt_at = clock_timestamp() + ($4::int * interval '1 millisecond')";
      const args = [job.id, claimId, status];
      if (delay !== null) args.push(delay);
      await query(tx, `UPDATE customer_email_change_notices SET status=$3, ${assignment}
        WHERE id=$1::uuid AND status='processing' AND claim_id=$2::uuid RETURNING id`, args);
    });
    return true;
  }

  async function request(value, ip) {
    const started = performance.now();
    const duration = 300 + randomInt(100);
    try {
      trustedLink(origin(), passwordPath, 'reset', '');
      await transaction(async tx => {
        if (!(await throttle(tx, 'request-ip', ip, 30, 900))) return;
        let email;
        try { email = normalizeEmail(value); } catch { return; }
        if (!(await throttle(tx, 'request-account', email, 4, 3600))) return;
        const account = await findAccount(tx, { email });
        if (account) await issue(tx, account, account.setupPending ? 'setup' : 'reset');
      });
    } finally {
      await wait(Math.max(0, duration - (performance.now() - started)));
    }
  }

  async function consume(token, password, ip) {
    if (!validPassword(password)) return 'invalid';
    if (!(await transaction(tx => throttle(tx, 'consume-ip', ip, 30, 900)))) return 'rate_limited';
    let tokenHash;
    try { tokenHash = hashToken(token); } catch { return 'invalid'; }

    const candidate = await transaction(async tx => {
      const [tokenRow] = await query(tx, `
        SELECT id, account_id, purpose, (expires_at <= clock_timestamp()) AS expired
        FROM customer_password_tokens WHERE token_hash = $1 AND purpose <> 'email-change' AND consumed_at IS NULL AND revoked_at IS NULL`, [tokenHash]);
      if (!tokenRow) return 'invalid';
      if (tokenRow.expired) return 'expired';
      const id = tokenRow.account_id;
      const account = await findAccount(tx, { accountId: id });
      if (!account || tokenRow.purpose !== (account.setupPending ? 'setup' : 'reset')) return 'invalid';
      if (!(await throttle(tx, 'consume-account', id, 10, 900))) return 'rate_limited';
      return { account, tokenRow };
    });
    if (typeof candidate === 'string') return candidate;

    // Argon2 must not hold a connection or account lock. Only a valid,
    // rate-limited token gets here. Recheck the locked snapshot before use.
    const { account: previous, tokenRow } = candidate;
    if (passwordAllowed && !await passwordAllowed(previous, password)) return 'invalid_password';
    const passwordHash = await hashPassword(password);
    return transaction(async tx => {
      const account = await findAccount(tx, { accountId: previous.id });
      if (!account || account.id !== previous.id || account.email !== previous.email ||
          account.setupPending !== previous.setupPending || account.passwordHash !== previous.passwordHash) return 'invalid';
      const [usable] = await query(tx, `
        SELECT id, (expires_at <= clock_timestamp()) AS expired FROM customer_password_tokens
        WHERE id = $1::uuid AND consumed_at IS NULL AND revoked_at IS NULL`, [tokenRow.id]);
      if (!usable) return 'invalid';
      if (usable.expired) return 'expired';
      const [consumed] = await query(tx, `
        UPDATE customer_password_tokens SET consumed_at = clock_timestamp()
        WHERE id = $1::uuid AND account_id = $2::uuid AND token_hash = $3 AND purpose = $4
          AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()
        RETURNING id`, [tokenRow.id, account.id, tokenHash, tokenRow.purpose]);
      if (!consumed) return 'expired';
      await updatePassword(tx, account, passwordHash, tokenRow.purpose);
      await query(tx, `
        UPDATE customer_password_outbox o SET status = 'expired', ${clearJob}
        WHERE o.id = $1::uuid AND ${processable}
        RETURNING o.id`, [tokenRow.id]);
      return 'changed';
    });
  }

  async function statuses(tx, accountIds) {
    if (!accountIds.length) return new Map();
    const rows = await query(tx, `
      SELECT DISTINCT ON (t.account_id) t.account_id, t.purpose,
        CASE WHEN t.consumed_at IS NOT NULL THEN 'completed'
             WHEN t.revoked_at IS NOT NULL OR t.expires_at <= clock_timestamp() THEN 'expired'
             ELSE o.status END AS status,
        o.status AS smtp_status,
        GREATEST(o.updated_at, t.consumed_at, t.revoked_at) AS updated_at
      FROM customer_password_tokens t JOIN customer_password_outbox o ON o.id = t.id
      WHERE t.purpose <> 'email-change' AND t.account_id IN (SELECT jsonb_array_elements_text($1::jsonb)::uuid)
      ORDER BY t.account_id, t.issued_at DESC, t.id DESC`, [JSON.stringify(accountIds)]);
    return new Map(rows.map(row => [row.account_id, {
      purpose: row.purpose, status: row.status, smtpStatus: row.smtp_status, updatedAt: new Date(row.updated_at),
    }]));
  }

  async function cleanup(tx) {
    await query(tx, `
      WITH stale AS (
        SELECT o.id, CASE WHEN (${activeToken}) THEN 'failed' ELSE 'expired' END AS terminal
        FROM customer_password_outbox o JOIN customer_password_tokens t ON t.id = o.id
        WHERE ${processable} AND (
          NOT (${activeToken}) OR
          (o.status = 'processing' AND o.attempts = 4 AND o.lease_until <= clock_timestamp())
        )
        ORDER BY o.id LIMIT 100 FOR UPDATE OF o SKIP LOCKED
      )
      UPDATE customer_password_outbox o SET status = s.terminal, ${clearJob}
      FROM stale s WHERE o.id = s.id RETURNING o.id`, []);
    await query(tx, `
      DELETE FROM customer_password_tokens WHERE id IN (
        SELECT id FROM customer_password_tokens
        WHERE expires_at < clock_timestamp() - interval '30 days'
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
      ) RETURNING id`, []);
    await query(tx, `
      DELETE FROM customer_password_rate_limits WHERE key IN (
        SELECT key FROM customer_password_rate_limits WHERE expires_at <= clock_timestamp()
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
      ) RETURNING key`, []);
  }

  async function claim(tx, claimId) {
    const [row] = await query(tx, `
      WITH candidate AS (
        SELECT o.id FROM customer_password_outbox o JOIN customer_password_tokens t ON t.id = o.id
        WHERE (${activeToken}) AND o.attempts < 4 AND (
          (o.status = 'queued' AND o.attempt_at <= clock_timestamp()) OR
          (o.status = 'processing' AND o.lease_until <= clock_timestamp())
        )
        ORDER BY o.attempt_at, o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
      )
      UPDATE customer_password_outbox o SET status = 'processing', attempts = o.attempts + 1,
        lease_until = clock_timestamp() + interval '2 minutes', claim_id = $1::uuid, updated_at = clock_timestamp()
      FROM candidate c, customer_password_tokens t WHERE o.id = c.id AND t.id = o.id
      RETURNING o.id, o.attempts, t.account_id`, [claimId]);
    return row;
  }

  async function finish(tx, jobId, claimId, status, delay) {
    const assignment = delay === null ? clearJob :
      "lease_until = NULL, claim_id = NULL, updated_at = clock_timestamp(), attempt_at = clock_timestamp() + ($4::int * interval '1 millisecond')";
    const args = [jobId, claimId, status];
    if (delay !== null) args.push(delay);
    await query(tx, `
      UPDATE customer_password_outbox SET status = $3, ${assignment}
      WHERE id = $1::uuid AND status = 'processing' AND claim_id = $2::uuid RETURNING id`, args);
  }

  async function deliverNext(mailer) {
    const claimId = randomUUID();
    const job = await transaction(async tx => {
      await cleanup(tx);
      return claim(tx, claimId);
    });
    if (!job) return false;
    const delivery = await transaction(async tx => {
      const [row] = await query(tx, `
        SELECT o.payload, t.purpose, t.previous_identity, t.target_email, t.expires_at, clock_timestamp() AS now
        FROM customer_password_outbox o JOIN customer_password_tokens t ON t.id = o.id
        WHERE o.id = $1::uuid AND o.status = 'processing' AND o.claim_id = $2::uuid
          AND o.lease_until > clock_timestamp() AND (${activeToken})`, [job.id, claimId]);
      if (!row) return null;
      if (row.purpose === 'email-change') {
        const account = await emailChange.findAccount(tx, job.account_id);
        return account?.email === row.previous_identity ? { email: row.target_email, row } : null;
      }
      const account = await findAccount(tx, { accountId: job.account_id });
      if (!account || row.purpose !== (account.setupPending ? 'setup' : 'reset')) return null;
      return { email: account.email, row };
    });

    let status = 'expired';
    let delay = null;
    if (delivery) {
      const { row, email } = delivery;
      try {
        const expiresAt = new Date(row.expires_at);
        const token = openToken(row.payload, outboxKey(env), {
          product, jobId: job.id, accountId: job.account_id, email, purpose: row.purpose, expiresAt,
        }, new Date(row.now));
        const url = trustedLink(origin(), row.purpose === 'email-change' ? emailChange.path : passwordPath, row.purpose, token);
        await mailer.send(renderPasswordEmail(product, row.purpose, {
          to: email, url, messageId: '<' + job.id + '@mumix.biz.id>',
        }));
        status = 'accepted';
      } catch (error) {
        delay = retryDelay(job.attempts, error);
        status = delay === null ? 'failed' : 'queued';
      }
    }
    await transaction(tx => finish(tx, job.id, claimId, status, delay));
    return true;
  }

  function startWorker() {
    if (!env.SMTP_HOST && !env.SMTP_PASSWORD) return async () => {};
    outboxKey(env);
    trustedLink(origin(), passwordPath, 'setup', '');
    const mailer = createMailer(createTransport, env, product);
    let running = Promise.resolve();
    let failed = false;
    let stopped = false;
    let timer;
    const tick = () => {
      running = (async () => {
        const passwordWorked = await deliverNext(mailer);
        const noticeWorked = await deliverNoticeNext(mailer);
        return passwordWorked || noticeWorked;
      })().then(worked => {
        failed = false;
        if (!stopped) timer = setTimeout(tick, worked ? 250 : 5000).unref();
      }).catch(() => {
        if (!failed) reportWorkerFailure();
        failed = true;
        if (!stopped) timer = setTimeout(tick, 5000).unref();
      });
    };
    timer = setTimeout(tick, 0).unref();
    return async () => {
      stopped = true;
      clearTimeout(timer);
      await running;
      mailer.close();
    };
  }

  return {
    issue, request, consume, revoke, statuses, startWorker, deliverNext, deliverNoticeNext,
    requestEmailChange, confirmEmailChange, cancelEmailChange, emailStatus, emailStatuses,
    async status(tx, accountId) { return (await statuses(tx, [accountId])).get(accountId) ?? null; },
  };
}
