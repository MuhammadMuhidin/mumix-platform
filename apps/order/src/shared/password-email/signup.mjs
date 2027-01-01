// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { Buffer } from 'node:buffer';
import { error as reportError } from 'node:console';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { env as runtimeEnv } from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import { createMailer, normalizeEmail, retryDelay, senderName, smtpOptions } from './index.mjs';

export const TRIAL_DAYS = 30;
export const SIGNUP_LIMITS = Object.freeze({ codeSeconds: 600, attempts: 5, cooldownSeconds: 60, perEmailDay: 5, perIpHour: 10, perDay: 50 });

export const signupResponses = Object.freeze({
  sent: [200, 'Periksa email Anda, termasuk folder spam.'],
  verified: [200, 'Email berhasil diverifikasi.'],
  created: [200, 'Akun uji coba dibuat.'],
  invalid: [400, 'Periksa kembali data. Kata sandi berisi 15–128 karakter dan berbeda dari email.'],
  invalid_code: [400, 'Verifikasi salah, kedaluwarsa, atau sudah digunakan. Minta kode baru bila perlu.'],
  rate_limited: [429, 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.'],
  busy: [429, 'Kapasitas pendaftaran sedang penuh. Coba lagi nanti.'],
  unavailable: [503, 'Email belum dapat dikirim. Coba lagi nanti.'],
});

function notice(product, code, loginUrl) {
  const name = senderName(product);
  const lines = code
    ? [`Kode verifikasi pendaftaran ${name}: ${code}`, 'Kode berlaku 10 menit dan hanya dapat dipakai sekali.', 'Jika Anda tidak meminta kode ini, abaikan email ini.']
    : [`Email ini sudah pernah digunakan di ${name}.`, `Jika sudah memiliki akun, silakan masuk atau pilih "Lupa kata sandi": ${loginUrl}`, 'Jika memerlukan bantuan, hubungi admin. Jika Anda tidak meminta pendaftaran, abaikan email ini.'];
  return {
    subject: code ? `Kode verifikasi ${name}` : `Anda sudah terdaftar di ${name}`,
    text: lines.join('\n\n'),
    html: lines.map(line => `<p>${line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')}</p>`).join(''),
  };
}

/**
 * Email-verified trial registration. Adapters own the product account model.
 * Requires the signup_requests, signup_verifications, signup_trials, signup_limits, signup_settings,
 * signup_outbox and signup_send_budget tables.
 * @param {any} options
 */
export function createSignup(options) {
  const { product, origin, transaction, query, emailTaken, createTrial, hashPassword, requireName, createTransport, maxEmailLength = 120,
    env = runtimeEnv, reportFailure = () => reportError('[signup] Pengiriman email gagal.') } = options;
  function digest(...parts) {
    const key = env.SMTP_OUTBOX_KEY;
    if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) throw new Error('INVALID_OUTBOX_KEY');
    return createHmac('sha256', Buffer.from(key, 'hex')).update(['signup', ...parts].join('\0')).digest('hex');
  }

  // Trial eligibility must survive rotation of the independently managed SMTP key.
  function trialIdentity(email) {
    return createHash('sha256').update('signup-trial\0').update(product).update('\0').update(email).digest('hex');
  }

  async function lockEmail(tx, emailHash) {
    await query(tx, 'SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended($1, 1687502194))', [emailHash]);
  }

  function outboxKey() {
    const key = env.SMTP_OUTBOX_KEY;
    if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) throw new Error('INVALID_OUTBOX_KEY');
    return Buffer.from(key, 'hex');
  }

  function seal(id, payload) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', outboxKey(), iv, { authTagLength: 16 });
    cipher.setAAD(Buffer.from(JSON.stringify([product, 'signup', id])));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }

  function open(id, payload) {
    const bytes = Buffer.from(payload, 'base64url');
    if (bytes.length < 29) throw new Error('INVALID_SIGNUP_PAYLOAD');
    const cipher = createDecipheriv('aes-256-gcm', outboxKey(), bytes.subarray(0, 12), { authTagLength: 16 });
    cipher.setAAD(Buffer.from(JSON.stringify([product, 'signup', id])));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const value = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'));
    if (typeof value !== 'object' || value === null ||
        !(value.code === null || (typeof value.code === 'string' && /^\d{6}$/.test(value.code)))) {
      throw new Error('INVALID_SIGNUP_PAYLOAD');
    }
    return { email: normalizeEmail(value.email), code: value.code };
  }

  async function allow(tx, subject, max, seconds) {
    const [row] = await query(tx, `
      INSERT INTO signup_limits AS l (key, hits, expires_at)
      VALUES ($1, 1, clock_timestamp() + ($3::int * interval '1 second'))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN l.expires_at <= clock_timestamp() THEN 1 ELSE l.hits + 1 END,
        expires_at = CASE WHEN l.expires_at <= clock_timestamp() THEN EXCLUDED.expires_at ELSE l.expires_at END
      WHERE l.expires_at <= clock_timestamp() OR l.hits < $2::int
      RETURNING key`, [digest('limit', subject), max, seconds]);
    return Boolean(row);
  }

  async function used(tx, email) {
    const [claim] = await query(tx, `SELECT email_hash FROM signup_seen_emails WHERE email_hash=$1
      UNION ALL SELECT email_hash FROM signup_trials WHERE email_hash=$1 LIMIT 1`, [trialIdentity(email)]);
    return Boolean(claim) || await emailTaken(tx, email);
  }

  async function request(input, ip) {
    let email, emailHash;
    try { email = normalizeEmail(input); } catch { return 'invalid'; }
    if (email.length > maxEmailLength) return 'invalid';
    try { emailHash = digest('email', email); smtpOptions(env); } catch { reportFailure(); return 'unavailable'; }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const outcome = await transaction(async tx => {
      const [settings] = await query(tx, 'SELECT enabled FROM signup_settings WHERE singleton=true FOR SHARE', []);
      if (!settings?.enabled) return 'unavailable';
      await lockEmail(tx, emailHash);
      await query(tx, `DELETE FROM signup_requests WHERE email_hash IN (SELECT email_hash FROM signup_requests
        WHERE expires_at <= clock_timestamp() LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING email_hash`, []);
      await query(tx, `DELETE FROM signup_verifications WHERE email_hash IN (SELECT email_hash FROM signup_verifications
        WHERE expires_at <= clock_timestamp() LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING email_hash`, []);
      await query(tx, `DELETE FROM signup_limits WHERE key IN (SELECT key FROM signup_limits
        WHERE expires_at <= clock_timestamp() LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING key`, []);
      // An unknown address is not a shared bucket: that would let one visitor block everyone.
      if (isIP(ip) && !await allow(tx, 'ip\0' + ip, SIGNUP_LIMITS.perIpHour, 3600)) return 'rate_limited';
      if (!await allow(tx, 'cooldown\0' + email, 1, SIGNUP_LIMITS.cooldownSeconds) ||
          !await allow(tx, 'email\0' + email, SIGNUP_LIMITS.perEmailDay, 86_400)) return 'rate_limited';
      if (!await allow(tx, 'day', SIGNUP_LIMITS.perDay, 86_400)) return 'busy';
      const registered = await used(tx, email);
      const id = randomUUID();
      await query(tx, 'DELETE FROM signup_verifications WHERE email_hash=$1 RETURNING email_hash', [emailHash]);
      await query(tx, `UPDATE signup_outbox SET status='expired',payload=NULL,claim_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
        WHERE email_hash=$1 AND status IN ('queued','processing') RETURNING id`, [emailHash]);
      if (!registered) {
        await query(tx, `INSERT INTO signup_requests (email_hash, code_hash, attempts, expires_at)
          VALUES ($1, $2, 0, now() + ($3::int * interval '1 second'))
          ON CONFLICT (email_hash) DO UPDATE SET code_hash=EXCLUDED.code_hash, attempts=0, expires_at=EXCLUDED.expires_at
          RETURNING email_hash`, [emailHash, digest('code', email, code), SIGNUP_LIMITS.codeSeconds]);
      } else {
        await query(tx, 'DELETE FROM signup_requests WHERE email_hash=$1 RETURNING email_hash', [emailHash]);
      }
      await query(tx, `INSERT INTO signup_outbox(id,email_hash,payload,status,attempt_at,expires_at,updated_at)
        VALUES($1::uuid,$2,$3,'queued',clock_timestamp(),now()+($4::int * interval '1 second'),clock_timestamp())
        RETURNING id`, [id, emailHash, seal(id, { email, code: registered ? null : code }), SIGNUP_LIMITS.codeSeconds]);
      return 'sent';
    });
    return outcome;
  }

  async function verify(input, ip) {
    let email, emailHash;
    try { email = normalizeEmail(input?.email); } catch { return { status: 'invalid' }; }
    if (email.length > maxEmailLength) return { status: 'invalid' };
    try { emailHash = digest('email', email); } catch { reportFailure(); return { status: 'unavailable' }; }
    const { code } = input;
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return { status: 'invalid_code' };
    const codeHash = digest('code', email, code);
    const proof = randomBytes(32).toString('hex');
    return transaction(async tx => {
      const [settings] = await query(tx, 'SELECT enabled FROM signup_settings WHERE singleton=true FOR SHARE', []);
      if (!settings?.enabled) return { status: 'unavailable' };
      await lockEmail(tx, emailHash);
      if (isIP(ip) && !await allow(tx, 'verify\0' + ip, 30, 900)) return { status: 'rate_limited' };
      const [row] = await query(tx, `UPDATE signup_requests SET attempts=attempts+1
        WHERE email_hash=$1 AND expires_at > clock_timestamp() AND attempts < $2::int
        RETURNING code_hash,expires_at::text AS expires_at`, [emailHash, SIGNUP_LIMITS.attempts]);
      if (!row || !timingSafeEqual(Buffer.from(row.code_hash, 'hex'), Buffer.from(codeHash, 'hex'))) {
        return { status: 'invalid_code' };
      }
      const [consumed] = await query(tx, `DELETE FROM signup_requests
        WHERE email_hash=$1 AND code_hash=$2 AND expires_at>clock_timestamp() RETURNING email_hash`, [emailHash, codeHash]);
      if (!consumed) return { status: 'invalid_code' };
      await query(tx, `INSERT INTO signup_verifications(email_hash,proof_hash,expires_at)
        VALUES($1,$2,$3::timestamptz) ON CONFLICT(email_hash) DO UPDATE SET
        proof_hash=EXCLUDED.proof_hash,expires_at=EXCLUDED.expires_at RETURNING email_hash`,
      [emailHash, digest('proof', email, proof), row.expires_at]);
      return { status: 'verified', proof };
    });
  }

  async function complete(input, ip) {
    let email, emailHash;
    try { email = normalizeEmail(input?.email); } catch { return { status: 'invalid' }; }
    if (email.length > maxEmailLength) return { status: 'invalid' };
    try { emailHash = digest('email', email); } catch { reportFailure(); return { status: 'unavailable' }; }
    const { proof, password } = input;
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof)) return { status: 'invalid_code' };
    if (typeof password !== 'string' || password.length < 15 || password.length > 128 ||
        password.toLowerCase() === email || (requireName && (!name || name.length > 100))) return { status: 'invalid' };
    const proofHash = digest('proof', email, proof);
    const valid = await transaction(async tx => {
      const [settings] = await query(tx, 'SELECT enabled FROM signup_settings WHERE singleton=true', []);
      if (!settings?.enabled) return 'unavailable';
      await lockEmail(tx, emailHash);
      if (isIP(ip) && !await allow(tx, 'complete\0' + ip, 30, 900)) return 'rate_limited';
      const [row] = await query(tx, `SELECT proof_hash FROM signup_verifications
        WHERE email_hash=$1 AND expires_at>clock_timestamp()`, [emailHash]);
      return row && timingSafeEqual(Buffer.from(row.proof_hash, 'hex'), Buffer.from(proofHash, 'hex')) ? 'ok' : 'invalid_code';
    });
    if (valid !== 'ok') return { status: valid };
    const passwordHash = await hashPassword(password);
    return transaction(async tx => {
      const [settings] = await query(tx, 'SELECT enabled FROM signup_settings WHERE singleton=true FOR SHARE', []);
      if (!settings?.enabled) return { status: 'unavailable' };
      await lockEmail(tx, emailHash);
      const [claimed] = await query(tx, `DELETE FROM signup_verifications
        WHERE email_hash=$1 AND proof_hash=$2 AND expires_at>clock_timestamp() RETURNING email_hash`, [emailHash, proofHash]);
      if (!claimed || await used(tx, email)) return { status: 'invalid_code' };
      const { tenantId, session, startedAt, endsAt } = await createTrial(tx, { email, passwordHash, name, days: TRIAL_DAYS });
      await query(tx, `INSERT INTO signup_trials (email_hash, tenant_id, started_at, ends_at)
        VALUES ($1, $2::uuid, $3::timestamptz, $4::timestamptz) RETURNING email_hash`, [trialIdentity(email), tenantId, startedAt, endsAt]);
      return { status: 'created', session };
    });
  }

  async function deliverNext(mailer) {
    const claimId = randomUUID();
    const job = await transaction(async tx => {
      const [settings] = await query(tx, 'SELECT enabled FROM signup_settings WHERE singleton=true FOR SHARE', []);
      await query(tx, `UPDATE signup_outbox SET status=CASE WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE 'failed' END,
        payload=NULL,claim_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
        WHERE id IN (SELECT id FROM signup_outbox WHERE status IN ('queued','processing')
          AND (expires_at<=clock_timestamp() OR (status='processing' AND attempts>=4 AND lease_until<=clock_timestamp()))
          LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING id`, []);
      await query(tx, `DELETE FROM signup_outbox WHERE id IN (SELECT id FROM signup_outbox
        WHERE status IN ('accepted','failed','expired') AND updated_at<clock_timestamp()-interval '30 days'
        LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING id`, []);
      if (!settings?.enabled) return null;
      const [lock] = await query(tx, 'SELECT pg_try_advisory_xact_lock(41369272) AS acquired', []);
      if (!lock?.acquired) return null;
      const [budget] = await query(tx, "SELECT attempts FROM signup_send_budget WHERE day=(now() AT TIME ZONE 'Asia/Jakarta')::date", []);
      if (Number(budget?.attempts ?? 0) >= SIGNUP_LIMITS.perDay) return null;
      const [row] = await query(tx, `WITH candidate AS (
        SELECT id FROM signup_outbox WHERE expires_at>clock_timestamp() AND attempts<4
          AND ((status='queued' AND attempt_at<=clock_timestamp()) OR (status='processing' AND lease_until<=clock_timestamp()))
          AND NOT EXISTS(SELECT 1 FROM customer_password_outbox WHERE status IN ('queued','processing') AND attempt_at<=clock_timestamp())
          AND NOT EXISTS(SELECT 1 FROM customer_email_change_notices WHERE status IN ('queued','processing') AND attempt_at<=clock_timestamp())
          AND NOT EXISTS(SELECT 1 FROM notification_outbox WHERE status IN ('queued','processing')
            AND valid_until>clock_timestamp() AND attempt_at<=clock_timestamp())
        ORDER BY attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE signup_outbox o SET status='processing',attempts=attempts+1,claim_id=$1::uuid,
        lease_until=clock_timestamp()+interval '2 minutes',updated_at=clock_timestamp()
        FROM candidate c WHERE o.id=c.id RETURNING o.id,o.payload,o.attempts`, [claimId]);
      if (row) await query(tx, `INSERT INTO signup_send_budget(day,attempts) VALUES((now() AT TIME ZONE 'Asia/Jakarta')::date,1)
        ON CONFLICT(day) DO UPDATE SET attempts=signup_send_budget.attempts+1 RETURNING day`, []);
      return row ?? null;
    });
    if (!job) return false;
    let status = 'accepted', delay = null;
    try {
      const {email, code} = open(job.id, job.payload);
      await mailer.send({ to: email, ...notice(product, code, origin() + '/login'), messageId: `<${job.id}@mumix.biz.id>` });
    } catch (error) {
      delay = retryDelay(Number(job.attempts), error);
      status = delay === null ? 'failed' : 'queued';
    }
    await transaction(tx => query(tx, `UPDATE signup_outbox SET status=$3,
      payload=CASE WHEN $3='queued' THEN payload ELSE NULL END,
      attempt_at=clock_timestamp()+($4::int * interval '1 millisecond'),claim_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
      WHERE id=$1::uuid AND claim_id=$2::uuid AND status='processing' RETURNING id`, [job.id, claimId, status, delay ?? 0]));
    return true;
  }

  let active = false;
  function startWorker() {
    if (!env.SMTP_HOST && !env.SMTP_PASSWORD) return async () => {};
    if (active) throw new Error('SIGNUP_WORKER_ALREADY_STARTED');
    active = true;
    let timer, pending, mailer, stopping, failed = false;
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
        stopping = Promise.resolve(pending).finally(() => mailer?.close()).finally(() => { active = false; });
      }
      return stopping;
    };
  }

  return { request, verify, complete, deliverNext, startWorker };
}

/** Lowercase URL segment for a business name; the random suffix resolves collisions and reserved words. */
export function slugCandidate(name, attempt = 0) {
  const base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  if (attempt === 0 && base.length >= 3) return base;
  return (base || 'usaha') + '-' + randomInt(1000, 1_000_000);
}
