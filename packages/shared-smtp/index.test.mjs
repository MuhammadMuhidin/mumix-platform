import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { issueToken, hashToken, sealToken, openToken, normalizeEmail, smtpOptions, retryDelay, createMailer } from './index.mjs';
import { bindQueryParameters, createRecovery, passwordStatusLabel, canResendReset } from './recovery.mjs';
import { renderEmailChangeNotice } from './message.mjs';

const now = new Date('2026-12-10T00:00:00Z');
const key = randomBytes(32).toString('hex');
const env = { SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_SECURE: 'false',
  SMTP_REQUIRE_TLS: 'true', SMTP_USER: 'test@example.com', SMTP_FROM_EMAIL: 'test@example.com', SMTP_PASSWORD: 'test-only' };

test('token purpose, expiry and entropy', () => {
  const setup = issueToken('setup', now), reset = issueToken('reset', now);
  assert.equal(setup.expiresAt - now, 86400000);
  assert.equal(reset.expiresAt - now, 1800000);
  assert.notEqual(setup.token, reset.token);
  assert.equal(setup.tokenHash, hashToken(setup.token));
  assert.notEqual(setup.tokenHash, setup.token);
  assert.throws(() => hashToken('invalid'));
  assert.throws(() => issueToken('constructor', now));
});

test('encrypted outbox is bound to recipient, job, product, purpose and expiry', () => {
  const issued = issueToken('reset', now);
  const context = { accountId: 'account', jobId: 'job', email: 'test@example.com', product: 'cash', purpose: 'reset', expiresAt: issued.expiresAt };
  const envelope = sealToken(issued.token, key, context);
  assert.notEqual(envelope, issued.token);
  assert.notEqual(sealToken(issued.token, key, context), envelope);
  assert.equal(openToken(envelope, key, context, now), issued.token);
  for (const change of [{ product: 'booking' }, { accountId: 'other' }, { jobId: 'other' }, { email: 'other@example.com' }, { purpose: 'setup' }, { expiresAt: new Date(issued.expiresAt.getTime()+1) }]) {
    assert.throws(() => openToken(envelope, key, { ...context, ...change }, now));
  }
  assert.throws(() => openToken(envelope, key, context, issued.expiresAt), /TOKEN_EXPIRED/);
  assert.throws(() => openToken(envelope, randomBytes(32).toString('hex'), context, now), /INVALID_ENVELOPE/);
});

test('email and fail-closed SMTP configuration', () => {
  assert.equal(normalizeEmail('  Customer@EXAMPLE.COM '), 'customer@example.com');
  for (const value of ['name', 'a@b', 'a..b@example.com', 'a@bad..com', 'a@example.com\nBcc:evil@example.com']) {
    assert.throws(() => normalizeEmail(value));
  }
  const options = smtpOptions(env);
  assert.equal(options.requireTLS, true);
  assert.equal(options.tls.rejectUnauthorized, true);
  assert.equal(options.debug, false);
  for (const patch of [{ SMTP_REQUIRE_TLS: 'false' }, { SMTP_SECURE: 'true' }, { SMTP_PASSWORD: '' }, { SMTP_FROM_EMAIL: 'other@example.com' }]) {
    assert.throws(() => smtpOptions({ ...env, ...patch }));
  }
});

test('only transient failures are retried, with bounded delays', () => {
  const transient = { responseCode: 451 };
  assert.deepEqual([1,2,3,4].map(n => retryDelay(n, transient)), [60000,300000,900000,null]);
  assert.equal(retryDelay(1, { code: 'EAUTH', responseCode: 454 }), 60000);
  assert.equal(retryDelay(1, { code: 'EAUTH', responseCode: 535 }), null);
  assert.equal(retryDelay(1, { code: 'EENVELOPE', responseCode: 450 }), 60000);
  assert.equal(retryDelay(1, { code: 'ETLS' }), null);
  assert.equal(retryDelay(1, { responseCode: 550 }), null);
  assert.equal(retryDelay(1, new Error('unknown')), null);
});

test('mailer uses per-product identity, rejects headers and verifies acceptance with mock transport', async () => {
  let sent;
  const mailer = createMailer(options => ({
    async verify() { assert.equal(options.requireTLS, true); },
    async sendMail(message) { sent = message; return { accepted: [message.to] }; },
  }), env, 'order');
  await mailer.verify();
  assert.deepEqual(await mailer.send({ to:'customer@example.com', subject:'Buat password', text:'text', html:'<p>text</p>' }), { status:'accepted' });
  assert.deepEqual(sent.from, { name:'Mumix Resto', address:'test@example.com' });
  await assert.rejects(mailer.send({ to:'customer@example.com', subject:'x\r\nBcc: x', text:'x', html:'x' }));
  const reject = createMailer(() => ({ async sendMail() { return { accepted: [] }; } }), env, 'cash');
  await assert.rejects(reject.send({ to:'customer@example.com', subject:'x', text:'x', html:'x' }), /SMTP_NOT_ACCEPTED/);
});

test('worker diagnostics omit the raw error and do not expose the runtime configuration', async () => {
  const reported = [];
  const recovery = createRecovery({
    product: 'order',
    origin: () => 'https://order.example.test',
    passwordPath: '/login/pengaturan-kata-sandi',
    env: { ...env, SMTP_OUTBOX_KEY: key },
    async transaction() { throw new Error('synthetic sensitive diagnostic'); },
    createTransport(options) {
      assert.equal(options.logger, false);
      assert.equal(options.debug, false);
      return {};
    },
    reportWorkerFailure(...fields) { reported.push(fields); },
  });
  const stop = recovery.startWorker();
  try {
    await wait(50);
    assert.deepEqual(reported, [[]]);
  } finally {
    await stop();
  }
});

test('Prisma query bindings preserve repeated and out-of-order parameters separately from SQL', () => {
  const text = 'SELECT $2::text, $1::int, $2::text';
  const value = "sample' input";
  assert.deepEqual(bindQueryParameters(text, [3, value]), {
    strings: ['SELECT ', '::text, ', '::int, ', '::text'],
    parameters: [value, 3, value],
  });
});

test('email change notice uses old address and contains no credential or recovery link', () => {
  for (const product of ['order', 'booking', 'cash', 'kos', 'laundry', 'absen']) {
    const message = renderEmailChangeNotice(product, { to: 'old@example.test', messageId: '<notice@example.test>' });
    assert.equal(message.to, 'old@example.test');
    assert.match(message.subject, /Permintaan perubahan email akun/);
    assert.ok(!message.html.includes('href='));
    assert.equal(message.attachments.length, 1);
  }
});

test('password status reflects link completion and only incomplete resets can be resent', () => {
  const delivery = (purpose, status) => ({ purpose, status });
  assert.equal(passwordStatusLabel(null, true), 'Belum diatur');
  assert.equal(passwordStatusLabel(null, false), 'Sudah diatur');
  assert.equal(passwordStatusLabel(delivery('setup', 'accepted'), true), 'Menunggu pengaturan');
  assert.equal(passwordStatusLabel(delivery('setup', 'completed'), false), 'Sudah diatur');
  assert.equal(passwordStatusLabel(delivery('setup', 'completed'), false, true), 'Kata sandi diperbarui');
  assert.equal(passwordStatusLabel(delivery('reset', 'accepted'), false), 'Menunggu reset');
  assert.equal(passwordStatusLabel(delivery('reset', 'completed'), false), 'Kata sandi diperbarui');
  assert.equal(passwordStatusLabel(delivery('reset', 'expired'), false), 'Sudah diatur');
  assert.equal(passwordStatusLabel(delivery('reset', 'failed'), false), 'Sudah diatur');
  assert.equal(canResendReset(delivery('reset', 'accepted')), true);
  assert.equal(canResendReset(delivery('reset', 'expired')), true);
  assert.equal(canResendReset(delivery('reset', 'completed')), false);
  assert.equal(canResendReset(delivery('setup', 'accepted')), false);
  assert.equal(canResendReset(null), false);
});

// Run the system notification contracts in the existing shared SMTP CI gate.
import './notification.test.mjs';

import './notification-worker.test.mjs';
