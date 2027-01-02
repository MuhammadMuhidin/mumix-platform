import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createSignup } from './signup.mjs';

function fixture({ registered = false, expireDuringHash = false, enabled = true, maxEmailLength = 120 } = {}) {
  const state = { queue: null, request: null, verification: null, messages: [], calls: [], finishes: [], created: 0, enabled };
  const env = {
    SMTP_OUTBOX_KEY: randomBytes(32).toString('hex'),
    SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_REQUIRE_TLS: 'true', SMTP_USER: 'sender@example.com',
    SMTP_FROM_EMAIL: 'sender@example.com', SMTP_PASSWORD: 'synthetic-password',
  };
  const signup = createSignup({
    product: 'cash', origin: () => 'https://cash.example.com',
    env, requireName: false, maxEmailLength, emailTaken: async () => registered,
    transaction: async work => work({}),
    async query(_tx, sql, args) {
      state.calls.push(sql);
      if (sql.includes('SELECT enabled FROM signup_settings')) return [{ enabled: state.enabled }];
      if (sql.includes('INSERT INTO signup_limits')) return [{ key: args[0] }];
      if (sql.includes('SELECT email_hash FROM signup_seen_emails')) return [];
      if (sql.includes('INSERT INTO signup_requests')) {
        state.request = { emailHash: args[0], codeHash: args[1], attempts: 0 };
        return [{ email_hash: args[0] }];
      }
      if (sql.includes('INSERT INTO signup_outbox')) {
        state.queue = { id: args[0], payload: args[2], attempts: 1 };
        return [{ id: args[0] }];
      }
      if (sql.includes('pg_try_advisory_xact_lock')) return [{ acquired: true }];
      if (sql.includes('SELECT attempts FROM signup_send_budget')) return [];
      if (sql.includes('FROM candidate c WHERE o.id=c.id')) return state.queue ? [state.queue] : [];
      if (sql.includes('UPDATE signup_outbox SET status=$3')) {
        state.finishes.push({ status: args[2], delay: args[3] });
        return [];
      }
      if (sql.includes('UPDATE signup_requests SET attempts=attempts+1')) {
        if (!state.request || state.request.attempts >= 5) return [];
        state.request.attempts++;
        return [{ code_hash: state.request.codeHash, expires_at: '2027-01-01T00:10:00Z' }];
      }
      if (sql.includes('DELETE FROM signup_requests') && sql.includes('code_hash=$2')) {
        assert.match(sql, /expires_at>clock_timestamp\(\)/);
        if (!state.request || state.request.codeHash !== args[1]) return [];
        state.request = null;
        return [{ email_hash: args[0] }];
      }
      if (sql.includes('DELETE FROM signup_verifications') && sql.includes('proof_hash=$2')) {
        assert.match(sql, /expires_at>clock_timestamp\(\)/);
        if (expireDuringHash || !state.verification || state.verification.proofHash !== args[1]) return [];
        state.verification = null;
        return [{ email_hash: args[0] }];
      }
      if (sql.includes('DELETE FROM signup_verifications WHERE email_hash=$1')) {
        state.verification = null;
        return [];
      }
      if (sql.includes('INSERT INTO signup_verifications')) {
        state.verification = { proofHash: args[1] };
        return [{ email_hash: args[0] }];
      }
      if (sql.includes('SELECT proof_hash FROM signup_verifications')) {
        return state.verification ? [{ proof_hash: state.verification.proofHash }] : [];
      }
      if (sql.includes('INSERT INTO signup_trials')) return [{ email_hash: args[0] }];
      return [];
    },
    hashPassword: async () => {
      if (state.beforeHash) await state.beforeHash();
      return 'synthetic-hash';
    },
    createTrial: async () => {
      state.created++;
      return { tenantId: '00000000-0000-4000-8000-000000000001', session: 'synthetic-session',
        startedAt: new Date('2027-01-01T00:00:00Z'), endsAt: new Date('2027-01-31T00:00:00Z') };
    },
    createTransport: () => { throw new Error('request must not start SMTP'); },
  });
  const mailer = { async send(message) { state.messages.push(message); } };
  return { signup, state, mailer };
}

test('signup queues encrypted mail without contacting SMTP and worker sends the code', async () => {
  const { signup, state, mailer } = fixture();
  assert.equal(await signup.request('New@Example.com', '192.0.2.1'), 'sent');
  assert.ok(state.queue);
  assert.equal(state.queue.payload.includes('new@example.com'), false);
  assert.equal(state.messages.length, 0);
  assert.equal(await signup.deliverNext(mailer), true);
  assert.equal(state.messages[0].to, 'new@example.com');
  assert.match(state.messages[0].text, /kode|Kode/);
  assert.match(state.messages[0].text, /\b\d{6}\b/);
  assert.ok(state.calls.some(sql => sql.includes('NOT EXISTS(SELECT 1 FROM customer_password_outbox')));
});

test('an existing address receives a neutral response without an OTP', async () => {
  const { signup, state, mailer } = fixture({ registered: true });
  assert.equal(await signup.request('existing@example.com', '192.0.2.2'), 'sent');
  assert.equal(state.request, null);
  await signup.deliverNext(mailer);
  assert.match(state.messages[0].text, /sudah pernah digunakan/);
  assert.doesNotMatch(state.messages[0].text, /\b\d{6}\b/);
});

test('email length respects the product account limit', async () => {
  const email = `${'a'.repeat(60)}@${'b'.repeat(60)}.example`;
  assert.ok(email.length > 120 && email.length < 254);
  assert.equal(await fixture().signup.request(email, '192.0.2.2'), 'invalid');
  assert.equal(await fixture({ maxEmailLength: 254 }).signup.request(email, '192.0.2.2'), 'sent');
});

test('tampered queued data is rejected without sending mail', async () => {
  const { signup, state, mailer } = fixture();
  await signup.request('new@example.com', '192.0.2.3');
  const payload = state.queue.payload;
  state.queue.payload = payload.slice(0, 20) + (payload[20] === 'A' ? 'B' : 'A') + payload.slice(21);
  assert.equal(await signup.deliverNext(mailer), true);
  assert.equal(state.messages.length, 0);
  assert.deepEqual(state.finishes, [{ status: 'failed', delay: 0 }]);
});

test('transient email failure is queued for retry', async () => {
  const { signup, state } = fixture();
  await signup.request('new@example.com', '192.0.2.3');
  await signup.deliverNext({ async send() { throw Object.assign(new Error('synthetic'), { code: 'ECONNECTION' }); } });
  assert.deepEqual(state.finishes, [{ status: 'queued', delay: 60_000 }]);
});

test('a verification expiring during password hashing cannot create an account', async () => {
  const { signup, state, mailer } = fixture({ expireDuringHash: true });
  await signup.request('new@example.com', '192.0.2.3');
  await signup.deliverNext(mailer);
  const code = state.messages[0].text.match(/\b\d{6}\b/)[0];
  const verified = await signup.verify({ email: 'new@example.com', code }, '192.0.2.3');
  assert.equal(verified.status, 'verified');
  assert.deepEqual(await signup.complete({ email: 'new@example.com', proof: verified.proof, password: 'synthetic password 123' }, '192.0.2.3'), { status: 'invalid_code' });
  assert.equal(state.created, 0);
});

test('a valid code creates exactly one trial and cannot be reused', async () => {
  const { signup, state, mailer } = fixture();
  await signup.request('new@example.com', '192.0.2.3');
  await signup.deliverNext(mailer);
  const code = state.messages[0].text.match(/\b\d{6}\b/)[0];
  const verified = await signup.verify({ email: 'new@example.com', code }, '192.0.2.3');
  assert.equal(verified.status, 'verified');
  assert.match(verified.proof, /^[a-f0-9]{64}$/);
  assert.notEqual(state.verification.proofHash, verified.proof);
  assert.deepEqual(await signup.verify({ email: 'new@example.com', code }, '192.0.2.3'), { status: 'invalid_code' });
  const input = { email: 'new@example.com', proof: verified.proof, password: 'synthetic password 123' };
  assert.deepEqual(await signup.complete(input, '192.0.2.3'), { status: 'created', session: 'synthetic-session' });
  assert.deepEqual(await signup.complete(input, '192.0.2.3'), { status: 'invalid_code' });
  assert.equal(state.created, 1);
});

test('a newly requested code invalidates an earlier verified proof', async () => {
  const { signup, state, mailer } = fixture();
  await signup.request('new@example.com', '192.0.2.3');
  await signup.deliverNext(mailer);
  const code = state.messages[0].text.match(/\b\d{6}\b/)[0];
  const verified = await signup.verify({ email: 'new@example.com', code }, '192.0.2.3');
  assert.equal(verified.status, 'verified');
  await signup.request('new@example.com', '192.0.2.3');
  assert.deepEqual(await signup.complete({ email: 'new@example.com', proof: verified.proof, password: 'synthetic password 123' }, '192.0.2.3'), { status: 'invalid_code' });
  assert.equal(state.created, 0);
});

test('five incorrect attempts prevent later use of the code', async () => {
  const { signup, state, mailer } = fixture();
  await signup.request('new@example.com', '192.0.2.3');
  await signup.deliverNext(mailer);
  const code = state.messages[0].text.match(/\b\d{6}\b/)[0];
  const input = { email: 'new@example.com', code: code === '123456' ? '654321' : '123456' };
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(await signup.verify(input, '192.0.2.3'), { status: 'invalid_code' });
  }
  assert.deepEqual(await signup.verify({ ...input, code }, '192.0.2.3'), { status: 'invalid_code' });
  assert.equal(state.created, 0);
});

test('disabled signup does not queue mail or create an account', async () => {
  const { signup, state, mailer } = fixture({ enabled: false });
  assert.equal(await signup.request('new@example.com', '192.0.2.4'), 'unavailable');
  assert.deepEqual(await signup.verify({ email: 'new@example.com', code: '123456' }, '192.0.2.4'), { status: 'unavailable' });
  assert.deepEqual(await signup.complete({ email: 'new@example.com', proof: 'a'.repeat(64), password: 'synthetic password 123' }, '192.0.2.4'), { status: 'unavailable' });
  assert.equal(await signup.deliverNext(mailer), false);
  assert.equal(state.queue, null);
  assert.equal(state.created, 0);
});

test('disabling signup during password hashing prevents account creation', async () => {
  const { signup, state, mailer } = fixture();
  await signup.request('new@example.com', '192.0.2.3');
  await signup.deliverNext(mailer);
  const code = state.messages[0].text.match(/\b\d{6}\b/)[0];
  const verified = await signup.verify({ email: 'new@example.com', code }, '192.0.2.3');
  assert.equal(verified.status, 'verified');
  let release;
  let started;
  const hashing = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  state.beforeHash = async () => { started(); await gate; };
  const pending = signup.complete({ email: 'new@example.com', proof: verified.proof, password: 'synthetic password 123' }, '192.0.2.3');
  await hashing;
  state.enabled = false;
  release();
  assert.deepEqual(await pending, { status: 'unavailable' });
  assert.equal(state.created, 0);
});
