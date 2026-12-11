import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailer } from './index.mjs';
import { NOTIFICATION_EVENTS, notificationEvent, notificationKey, notificationReminderAt, renderSystemNotification } from './notification.mjs';

const account = '00000000-0000-4000-8000-000000000001';
const deadline = new Date('2027-01-01T17:30:00Z');

test('system notification catalog matches the agreed product scope', () => {
  assert.equal(Object.keys(NOTIFICATION_EVENTS).length, 21);
  const counts = Object.fromEntries(['wedding', 'order', 'booking', 'cash'].map(product => [
    product, Object.values(NOTIFICATION_EVENTS).filter(e => e.products.includes(product)).length,
  ]));
  assert.deepEqual(counts, { wedding: 9, order: 10, booking: 14, cash: 12 });
  for (const [product, kind] of [['wedding', 'subscription.activated'], ['order', 'booking.created'], ['booking', 'cash.proof-ready'], ['order', 'subscription.revoked'], ['cash', 'constructor']]) {
    assert.throws(() => notificationEvent(product, kind), /INVALID_NOTIFICATION_EVENT/);
  }
  assert.ok(notificationEvent('order', 'account.password-updated').priority < notificationEvent('order', 'subscription.reminder-1').priority);
});

test('stable deduplication identity isolates products, accounts, event type and occurrence', () => {
  const key = notificationKey('booking', 'account.password-updated', account, 'revision:1');
  assert.equal(key, notificationKey('booking', 'account.password-updated', account, 'revision:1'));
  for (const other of [
    notificationKey('order', 'account.password-updated', account, 'revision:1'),
    notificationKey('booking', 'account.email-confirmed', account, 'revision:1'),
    notificationKey('booking', 'account.password-updated', '00000000-0000-4000-8000-000000000002', 'revision:1'),
    notificationKey('booking', 'account.password-updated', account, 'revision:2'),
  ]) assert.notEqual(key, other);
  assert.throws(() => notificationKey('booking', 'account.password-updated', 'invalid', 'revision:1'));
  assert.throws(() => notificationKey('booking', 'account.password-updated', account, ''));
});

test('reminders use WIB calendar days across month and year boundaries', () => {
  assert.equal(notificationReminderAt('cash', 'subscription.reminder-7', deadline).toISOString(), '2026-12-26T01:00:00.000Z');
  assert.equal(notificationReminderAt('wedding', 'invitation.reminder-1', deadline).toISOString(), '2027-01-01T01:00:00.000Z');
  assert.throws(() => notificationReminderAt('cash', 'subscription.expired', deadline), /NOT_A_REMINDER/);
  assert.throws(() => notificationReminderAt('cash', 'subscription.reminder-1', new Date(NaN)));
});

test('every notification renders only its approved product identity and content', () => {
  for (const [kind, definition] of Object.entries(NOTIFICATION_EVENTS)) {
    for (const product of definition.products) {
      const key = notificationKey(product, kind, account, 'event-1');
      const message = renderSystemNotification(product, kind, {
        to: 'Customer@Example.test', key, deadline: definition.daysBefore === null ? undefined : deadline,
      });
      assert.equal(message.to, 'customer@example.test');
      assert.match(message.subject, /Mumix/);
      assert.equal(message.messageId, '<notification-' + key + '@mumix.biz.id>');
      assert.equal(message.attachments[0].filename, product + '.png');
      assert.match(message.html, /cid:product-logo@mumix.biz.id/);
      assert.ok(!message.html.includes('href='));
      assert.ok(!message.html.includes('Customer@'));
    }
  }
  const key = notificationKey('cash', 'subscription.reminder-1', account, 'event-1');
  assert.throws(() => renderSystemNotification('cash', 'subscription.reminder-1', { to: 'a@example.test', key }), /MISSING_NOTIFICATION_DEADLINE/);
  assert.throws(() => renderSystemNotification('cash', 'subscription.reminder-1', { to: 'a@example.test\nBcc:x', key, deadline }));
});

test('system notification can use existing SMTP transport without sending real mail', async () => {
  let sent;
  const mailer = createMailer(() => ({
    async sendMail(message) { sent = message; return { accepted: [message.to] }; },
  }), { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_REQUIRE_TLS: 'true', SMTP_USER: 'test@example.test', SMTP_FROM_EMAIL: 'test@example.test', SMTP_PASSWORD: 'mock' }, 'cash');
  const key = notificationKey('cash', 'cash.proof-ready', account, 'proof-1');
  const message = renderSystemNotification('cash', 'cash.proof-ready', { to: 'customer@example.test', key });
  assert.deepEqual(await mailer.send(message), { status: 'accepted' });
  assert.equal(sent.messageId, message.messageId);
  assert.equal(sent.from.name, 'Mumix Cash');
});

test('notification identity rejects all ASCII controls without changing valid Unicode identities', () => {
  for (const value of ['event\u0000', 'event\n', 'event\r', 'event\u001f', 'event\u007f']) {
    assert.throws(() => notificationKey('order', 'account.password-updated', account, value), /INVALID_NOTIFICATION_IDENTITY/);
  }
  assert.match(notificationKey('order', 'account.password-updated', account, 'perubahan-é'), /^[a-f0-9]{64}$/);
});
