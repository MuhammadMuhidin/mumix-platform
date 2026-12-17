import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { test, before, after } from 'node:test';
import pg from 'pg';
import { createMailer, hashToken, openToken } from '../../src/shared/password-email/index.mjs';
import { createRecovery } from '../../src/shared/password-email/recovery.mjs';

const url = process.env.CONTROL_DATABASE_URL;
if (process.env.BOOKING_TEST_ONLY !== '1' || !url || !/^booking_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1))) {
  throw new Error('Disposable booking_test_* database required');
}
const pool = new pg.Pool({ connectionString: url });
// A replay may share a database with earlier fixtures encrypted using
// another key. Hold those rows as a competing worker for this suite only.
let previousJobs;
before(async () => {
  previousJobs = await pool.connect();
  await previousJobs.query('BEGIN');
  await previousJobs.query("SELECT id FROM customer_password_outbox WHERE status IN ('queued','processing') FOR UPDATE");
});
after(async () => {
  if (previousJobs) {
    try { await previousJobs.query('ROLLBACK'); }
    finally { previousJobs.release(); }
  }
  await pool.end();
});

const env = {
  SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_REQUIRE_TLS: 'true',
  SMTP_USER: 'sender@example.test', SMTP_FROM_EMAIL: 'sender@example.test',
  SMTP_PASSWORD: 'synthetic-app-password',
  SMTP_OUTBOX_KEY: randomBytes(32).toString('hex'),
};

async function transaction(callback) {
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    const result = await callback(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK');
    throw error;
  } finally {
    tx.release();
  }
}

const options = {
  product: 'booking', origin: () => 'https://booking.example.test', passwordPath: '/login/pengaturan-kata-sandi', env,
  transaction,
  query: async (tx, sql, values) => (await tx.query(sql, values)).rows,
  async findAccount(tx, { accountId, email }) {
    const { rows } = await tx.query(`
      SELECT a.id, a.username AS email, a.password_hash AS "passwordHash", a.password_setup_pending AS "setupPending"
      FROM accounts a JOIN tenants t ON a.tenant_id=t.id
      WHERE a.role='owner' AND a.active AND t.suspension<>'blocked' AND
        (a.id=$1::uuid OR a.username=$2::text) FOR UPDATE OF a`, [accountId, email]);
    return rows[0] ?? null;
  },
  passwordAllowed(account, password) { return password !== account.email; },
  async hashPassword(password) { return 'test-hash:' + hashToken(password); },
  async updatePassword(tx, account, passwordHash) {
    await tx.query('UPDATE accounts SET password_hash=$2,password_setup_pending=false WHERE id=$1', [account.id, passwordHash]);
    await tx.query('DELETE FROM sessions WHERE account_id=$1', [account.id]);
  },
};

const recovery = createRecovery(options);
const password = 'a'.repeat(64);

async function fixture({ role = 'owner', pending = false, blocked = false, email } = {}) {
  const tenantId = randomUUID();
  const id = randomUUID();
  email ??= 'customer+' + id + '@example.test';
  await pool.query(`INSERT INTO tenants(id,name,expires_at,suspension)
    VALUES($1,'Shared recovery fixture',now()-interval '1 day',$2)`, [tenantId, blocked ? 'blocked' : 'none']);
  await pool.query(`INSERT INTO accounts(id,tenant_id,role,username,password_hash,password_setup_pending)
    VALUES($1,$2,$3,$4,'unchanged',$5)`, [id, role === 'admin' ? null : tenantId, role, email, pending]);
  return { id, email, setupPending: pending, tenantId };
}

async function job(account) {
  const { rows } = await pool.query(`
    SELECT o.*, t.account_id,t.token_hash,t.purpose,t.issued_at,t.expires_at,t.consumed_at,t.revoked_at
    FROM customer_password_outbox o JOIN customer_password_tokens t USING(id)
    WHERE t.account_id=$1 ORDER BY t.issued_at DESC LIMIT 1`, [account.id]);
  return rows[0];
}

async function tokenFor(account) {
  const row = await job(account);
  return openToken(row.payload, env.SMTP_OUTBOX_KEY, {
    product: 'booking', accountId: account.id, email: account.email,
    jobId: row.id, purpose: row.purpose, expiresAt: row.expires_at,
  });
}

async function issue(account, purpose = account.setupPending ? 'setup' : 'reset') {
  return transaction(async tx => recovery.issue(tx, await options.findAccount(tx, { accountId: account.id }), purpose));
}

test('setup and outbox roll back together; one concurrent consumer updates credentials and revokes sessions', async () => {
  const account = await fixture({ pending: true });
  await assert.rejects(transaction(async tx => {
    await options.findAccount(tx, { accountId: account.id });
    assert.equal(await recovery.issue(tx, account, 'setup'), true);
    throw new Error('rollback test');
  }), /rollback test/);
  assert.equal(await job(account), undefined);
  assert.equal(await issue(account), true);
  const row = await job(account);
  const token = await tokenFor(account);
  assert.equal(row.expires_at - row.issued_at, 86_400_000);
  assert.equal(row.token_hash, hashToken(token));
  assert.notEqual(row.payload, token);
  assert.equal(row.payload.includes(token), false);
  assert.equal(await recovery.consume(token, account.email, '192.0.2.10'), 'invalid_password');
  assert.equal((await job(account)).consumed_at, null);
  await pool.query(`INSERT INTO sessions(token_hash,account_id,expires_at)
    VALUES($1,$2,now()+interval '1 day'),($3,$2,now()+interval '1 day')`, [randomUUID(), account.id, randomUUID()]);
  const results = await Promise.all([
    recovery.consume(token, password, '192.0.2.10'),
    recovery.consume(token, password, '192.0.2.11'),
  ]);
  assert.deepEqual(results.sort(), ['changed', 'invalid']);
  const { rows: [state] } = await pool.query(`SELECT a.password_hash,a.password_setup_pending,a.active,
    (SELECT count(*)::int FROM sessions WHERE account_id=a.id) AS sessions,
    t.suspension, t.expires_at < now() AS expired
    FROM accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.id=$1`, [account.id]);
  assert.deepEqual(state, {
    password_hash: 'test-hash:' + hashToken(password), password_setup_pending: false,
    active: true, sessions: 0, suspension: 'none', expired: true,
  });
  assert.deepEqual([(await job(account)).status, (await job(account)).payload], ['expired', null]);
  assert.equal(await recovery.consume(token, password, '192.0.2.11'), 'invalid');
  assert.equal((await transaction(tx => recovery.status(tx, account.id))).status, 'completed');
});

test('public requests are generic, rate limited and recover expired subscriptions while excluding other roles and blocked users', async () => {
  const owner = await fixture();
  const staff = await fixture({ role: 'staff' });
  const admin = await fixture({ role: 'admin' });
  const blocked = await fixture({ blocked: true });
  const unknown = 'unknown+' + randomUUID() + '@example.test';
  const requests = [owner.email.toUpperCase(), staff.email, admin.email, blocked.email, unknown, 'invalid'];
  assert.deepEqual(await Promise.all(requests.map(email => recovery.request(email, '192.0.2.20'))), requests.map(() => undefined));
  assert.equal((await job(owner)).purpose, 'reset');
  assert.equal((await job(owner)).expires_at - (await job(owner)).issued_at, 1_800_000);
  for (const excluded of [staff, admin, blocked]) assert.equal(await job(excluded), undefined);
  assert.equal(await issue(owner), false);

  const first = await tokenFor(owner);
  await pool.query("UPDATE customer_password_tokens SET issued_at=clock_timestamp()-interval '61 seconds' WHERE account_id=$1", [owner.id]);
  assert.equal(await issue(owner), true);
  assert.equal(await recovery.consume(first, password, '192.0.2.30'), 'invalid');
  const current = await tokenFor(owner);
  assert.notEqual(current, first);
  const revoked = await pool.query("SELECT o.payload,o.status,t.revoked_at FROM customer_password_tokens t JOIN customer_password_outbox o USING(id) WHERE t.token_hash=$1", [hashToken(first)]);
  assert.equal(revoked.rows[0].status, 'expired');
  assert.equal(revoked.rows[0].payload, null);
  assert.ok(revoked.rows[0].revoked_at);
  await pool.query(`UPDATE customer_password_tokens SET issued_at=issued_at-interval '31 minutes',
    expires_at=expires_at-interval '31 minutes' WHERE account_id=$1`, [owner.id]);
  assert.equal(await recovery.consume(current, password, '192.0.2.31'), 'expired');
  assert.equal(await recovery.deliverNext({ async send() { assert.fail('Expired token must not send'); } }), false);
  const expiredJob = await job(owner);
  assert.equal(expiredJob.token_hash, hashToken(current));
  assert.deepEqual([expiredJob.status, expiredJob.payload], ['expired', null]);

  const limited = await fixture();
  await Promise.all(Array.from({ length: 30 }, () => recovery.request(unknown, '192.0.2.40')));
  assert.equal(await recovery.request(limited.email, '192.0.2.40'), undefined);
  assert.equal(await job(limited), undefined);
  await Promise.all(Array.from({ length: 4 }, (_, i) => recovery.request(limited.email, '192.0.2.5' + i)));
  await pool.query("UPDATE customer_password_tokens SET issued_at=clock_timestamp()-interval '61 seconds' WHERE account_id=$1", [limited.id]);
  const existing = (await job(limited)).id;
  assert.equal(await recovery.request(limited.email, '192.0.2.60'), undefined);
  assert.equal((await job(limited)).id, existing);
  await transaction(tx => recovery.revoke(tx, limited.id));
});

test('temporary SMTP failures retry the same link exactly four times; permanent failures discard payload', async () => {
  const account = await fixture();
  assert.equal(await issue(account), true);
  const ids = [];
  const links = [];
  const mailer = createMailer(() => ({
    async sendMail(message) {
      ids.push(message.messageId);
      links.push(message.text.match(/https:\/\/[^\s]+/)[0]);
      throw Object.assign(new Error('synthetic raw SMTP content'), { code: 'EENVELOPE', responseCode: 450 });
    },
  }), env, 'booking');

  for (let attempt = 1; attempt <= 4; attempt++) {
    assert.equal(await recovery.deliverNext(mailer), true);
    const row = await job(account);
    assert.equal(row.attempts, attempt);
    if (attempt < 4) {
      assert.equal(row.status, 'queued');
      assert.ok(Math.abs(row.attempt_at - row.updated_at - [60_000, 300_000, 900_000][attempt - 1]) <= 1);
      await pool.query("UPDATE customer_password_outbox SET attempt_at=now()-interval '1 second' WHERE id=$1", [row.id]);
    } else {
      assert.equal(row.status, 'failed');
      assert.equal(row.payload, null);
    }
  }
  assert.equal(new Set(ids).size, 1);
  assert.equal(new Set(links).size, 1);
  assert.equal(await recovery.deliverNext(mailer), false);

  const refused = await fixture();
  assert.equal(await issue(refused), true);
  const permanent = createMailer(() => ({
    async sendMail() { throw Object.assign(new Error('smtp synthetic rejection'), { responseCode: 550 }); },
  }), env, 'booking');
  assert.equal(await recovery.deliverNext(permanent), true);
  const last = await job(refused);
  assert.deepEqual([last.status, last.attempts, last.payload], ['failed', 1, null]);
});

test('expired claim is recovered; simultaneous worker cannot claim fenced job; server acceptance removes ciphertext', { timeout: 30_000 }, async () => {
  const account = await fixture();
  assert.equal(await issue(account), true);
  const row = await job(account);
  await pool.query(`UPDATE customer_password_outbox SET status='processing', attempts=1, claim_id=$2,
    lease_until=clock_timestamp()-interval '1 second' WHERE id=$1`, [row.id, randomUUID()]);

  const gate = new EventEmitter();
  const dispatched = once(gate, 'dispatched');
  let sent = 0;
  const mailer = createMailer(() => ({
    async sendMail(message) {
      sent++;
      assert.match(message.text, /30 menit/);
      assert.match(message.text, /https:\/\/booking.example.test\/login\/pengaturan-kata-sandi\?tujuan=reset#[a-f0-9]{64}/);
      assert.match(message.html, /cid:product-logo/);
      assert.equal(message.attachments[0].contentType, 'image/png');
      const resume = once(gate, 'resume');
      gate.emit('dispatched');
      await resume;
      return { accepted: [message.to] };
    },
  }), env, 'booking');
  const first = recovery.deliverNext(mailer);
  await dispatched;
  try {
    const state = await transaction(tx => recovery.status(tx, account.id));
    assert.equal(state.status, 'processing');
    assert.equal(await recovery.deliverNext(mailer), false);
  } finally {
    gate.emit('resume');
  }
  assert.equal(await first, true);
  const accepted = await job(account);
  assert.equal(sent, 1);
  assert.deepEqual([accepted.status, accepted.attempts, accepted.payload, accepted.claim_id], ['accepted', 2, null, null]);

  const lost = await fixture();
  assert.equal(await issue(lost), true);
  const lostJob = await job(lost);
  await pool.query(`UPDATE customer_password_outbox SET status='processing', attempts=4, claim_id=$2,
    lease_until=clock_timestamp()-interval '1 second' WHERE id=$1`, [lostJob.id, randomUUID()]);
  assert.equal(await recovery.deliverNext(mailer), false);
  assert.deepEqual([(await job(lost)).status, (await job(lost)).payload], ['failed', null]);
});

test('accepted SMTP history does not mask consumed or expired reset links', async () => {
  const account = await fixture();
  assert.equal(await issue(account), true);
  const token = await tokenFor(account);
  const row = await job(account);
  await pool.query("UPDATE customer_password_outbox SET status='accepted',payload=NULL WHERE id=$1", [row.id]);
  const read = () => transaction(tx => recovery.status(tx, account.id));
  assert.equal((await read()).status, 'accepted');
  assert.equal(await recovery.consume(token, password, '192.0.2.90'), 'changed');
  assert.equal((await read()).status, 'completed');
  assert.equal((await read()).smtpStatus, 'accepted');
  // Age the whole account history equally, keeping the newer reset newer than the consumed one.
  assert.equal(await issue(account), true);
  const next = await job(account);
  assert.notEqual(next.id, row.id);
  await pool.query("UPDATE customer_password_outbox SET status='accepted',payload=NULL WHERE id=$1", [next.id]);
  await pool.query("UPDATE customer_password_tokens SET issued_at=issued_at-interval '31 minutes',expires_at=expires_at-interval '31 minutes' WHERE account_id=$1", [account.id]);
  assert.equal((await job(account)).id, next.id);
  assert.equal((await read()).status, 'expired');
  assert.equal((await read()).smtpStatus, 'accepted');
});

test('recovery releases the account lock during hashing and rejects changed credentials', async () => {
  const account = await fixture();
  await issue(account);
  const token = await tokenFor(account);
  const competing = createRecovery({
    ...options,
    async hashPassword(value) {
      await transaction(async tx => {
        await tx.query("SET LOCAL lock_timeout='1s'");
        await tx.query("UPDATE accounts SET password_hash='rotated' WHERE id=$1", [account.id]);
      });
      return options.hashPassword(value);
    },
  });
  assert.equal(await competing.consume(token, password, '192.0.2.201'), 'invalid');
  assert.equal((await job(account)).consumed_at, null);
  assert.equal((await pool.query('SELECT password_hash FROM accounts WHERE id=$1', [account.id])).rows[0].password_hash, 'rotated');
});
