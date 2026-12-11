// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { normalizeEmail, senderName } from './index.mjs';
import { marks } from './marks.mjs';

const all = ['wedding', 'order', 'booking', 'cash'];
const subscription = ['order', 'booking', 'cash'];

function event(products, subject, body, priority = 10, daysBefore = null) {
  return Object.freeze({ products: Object.freeze([...products]), subject, body, priority, daysBefore });
}

// Keep this catalog closed: callers cannot supply arbitrary subjects, HTML or recipients.
export const NOTIFICATION_EVENTS = Object.freeze({
  'account.password-updated': event(all, 'Kata sandi diperbarui', 'Kata sandi akun Anda telah diperbarui. Jika bukan Anda yang melakukan perubahan ini, segera hubungi layanan pelanggan Mumix.', 0),
  'account.email-confirmed': event(all, 'Email berhasil diperbarui', 'Alamat email baru untuk akun Anda telah berhasil dikonfirmasi.', 0),
  'account.deactivated': event(all, 'Akun dinonaktifkan', 'Admin telah menonaktifkan akun Anda. Hubungi layanan pelanggan Mumix jika memerlukan bantuan.', 0),
  'account.reactivated': event(all, 'Akun diaktifkan kembali', 'Admin telah mengaktifkan kembali akun Anda. Akses layanan tetap mengikuti status layanan atau langganan Anda.', 0),
  'subscription.activated': event(subscription, 'Langganan diaktifkan', 'Paket langganan Anda telah diaktifkan. Rincian paket tersedia di akun Anda.'),
  'subscription.renewed': event(subscription, 'Langganan diperpanjang', 'Masa aktif langganan Anda telah diperpanjang. Rincian paket tersedia di akun Anda.'),
  'subscription.reactivated': event(subscription, 'Langganan diaktifkan kembali', 'Langganan Anda telah diaktifkan kembali. Rincian paket tersedia di akun Anda.'),
  'subscription.reminder-7': event(subscription, 'Pengingat masa aktif langganan', 'Masa aktif langganan Anda akan berakhir dalam 7 hari kalender. Silakan periksa rincian langganan di akun Anda.', 20, 7),
  'subscription.reminder-1': event(subscription, 'Pengingat masa aktif langganan', 'Masa aktif langganan Anda akan berakhir besok. Silakan periksa rincian langganan di akun Anda.', 20, 1),
  'subscription.expired': event(subscription, 'Langganan kedaluwarsa', 'Masa aktif langganan Anda telah berakhir. Hubungi layanan pelanggan Mumix untuk informasi perpanjangan.'),
  'subscription.revoked': event(['cash'], 'Langganan dicabut', 'Admin telah mencabut langganan Anda. Hubungi layanan pelanggan Mumix jika memerlukan bantuan.'),
  'invitation.assigned': event(['wedding'], 'Undangan diberikan', 'Undangan telah diberikan kepada akun Anda. Silakan masuk untuk meninjau dan melengkapi undangan.'),
  'invitation.published': event(['wedding'], 'Undangan dipublikasikan', 'Undangan Anda telah berhasil dipublikasikan. Tautan undangan tersedia di akun Anda.'),
  'invitation.reminder-7': event(['wedding'], 'Pengingat masa aktif undangan', 'Masa aktif undangan Anda akan berakhir dalam 7 hari kalender. Silakan periksa undangan di akun Anda.', 20, 7),
  'invitation.reminder-1': event(['wedding'], 'Pengingat masa aktif undangan', 'Masa aktif undangan Anda akan berakhir besok. Silakan periksa undangan di akun Anda.', 20, 1),
  'invitation.expired': event(['wedding'], 'Undangan kedaluwarsa', 'Masa aktif undangan Anda telah berakhir. Hubungi layanan pelanggan Mumix jika memerlukan bantuan.'),
  'booking.created': event(['booking'], 'Reservasi baru', 'Ada reservasi baru dari halaman publik usaha Anda. Silakan periksa detailnya di dasbor.'),
  'booking.proof-ready': event(['booking'], 'Bukti pembayaran siap diperiksa', 'Bukti pembayaran reservasi telah tersedia untuk diperiksa. Silakan buka dasbor.'),
  'booking.reschedule-requested': event(['booking'], 'Permintaan perubahan jadwal', 'Ada permintaan perubahan jadwal reservasi. Silakan periksa permintaan tersebut di dasbor.'),
  'booking.cancellation-requested': event(['booking'], 'Permintaan pembatalan', 'Ada permintaan pembatalan reservasi. Silakan periksa permintaan tersebut di dasbor.'),
  'cash.proof-ready': event(['cash'], 'Bukti pembayaran siap diperiksa', 'Bukti pembayaran anggota telah tersedia untuk diperiksa. Silakan buka dasbor.'),
});

export function notificationEvent(product, kind) {
  if (!Object.hasOwn(NOTIFICATION_EVENTS, kind) || !NOTIFICATION_EVENTS[kind].products.includes(product)) {
    throw new Error('INVALID_NOTIFICATION_EVENT');
  }
  return NOTIFICATION_EVENTS[kind];
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validDate(value) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw new Error('INVALID_NOTIFICATION_DATE');
}

// occurrence must identify the committed transition (e.g. subscription ID, account
// version, or entity ID + revision). Never use a random value on each retry.
export function notificationKey(product, kind, accountId, occurrence) {
  notificationEvent(product, kind);
  if (typeof accountId !== 'string' || !uuid.test(accountId) ||
      typeof occurrence !== 'string' || !occurrence || occurrence.length > 256 || Array.from(occurrence).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    throw new Error('INVALID_NOTIFICATION_IDENTITY');
  }
  return createHash('sha256').update(JSON.stringify([product, kind, accountId.toLowerCase(), occurrence])).digest('hex');
}

// Calendar-day reminders at 08:00 WIB (Asia/Jakarta, UTC+07:00).
// The caller must compare the current authoritative deadline before enqueue and send.
export function notificationReminderAt(product, kind, deadline) {
  const definition = notificationEvent(product, kind);
  validDate(deadline);
  if (definition.daysBefore === null) throw new Error('NOT_A_REMINDER');
  const local = new Date(deadline.getTime() + 7 * 3600000);
  local.setUTCHours(8, 0, 0, 0);
  local.setUTCDate(local.getUTCDate() - definition.daysBefore);
  const result = new Date(local.getTime() - 7 * 3600000);
  validDate(result);
  return result;
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

// No tokens, financial details, private booking URLs or user-generated HTML.
// The worker resolves the current recipient through its own product adapter.
/** @param {import('./index.mjs').Product} product
 * @param {string} kind
 * @param {{to?: string, key?: string, deadline?: Date}} [options]
 */
export function renderSystemNotification(product, kind, { to, key, deadline } = {}) {
  const definition = notificationEvent(product, kind);
  const recipient = normalizeEmail(to);
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) throw new Error('INVALID_NOTIFICATION_KEY');
  if (definition.daysBefore !== null && deadline === undefined) throw new Error('MISSING_NOTIFICATION_DEADLINE');
  const name = senderName(product);
  const { accent, png } = marks[product];
  const cid = 'product-logo@mumix.biz.id';
  const lines = [definition.body];
  if (deadline !== undefined) {
    validDate(deadline);
    const date = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short' }).format(deadline);
    lines.push('Masa aktif berakhir: ' + date + ' WIB.');
  }
  const paragraphs = lines.map(line => '<p style="margin:0 0 16px">' + escapeHtml(line) + '</p>').join('');
  return {
    to: recipient,
    messageId: '<notification-' + key + '@mumix.biz.id>',
    subject: definition.subject + ' · ' + name,
    text: [name, definition.subject, ...lines].join('\n\n'),
    html: '<!doctype html><html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
      '<body style="margin:0;background:#f3f5f6;color:#172b24;font:16px/1.55 Arial,sans-serif">' +
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">' +
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #dce5df;border-radius:12px"><tr><td style="padding:26px 24px">' +
      '<table role="presentation" cellspacing="0" cellpadding="0"><tr><td><img src="cid:' + cid + '" width="40" height="40" alt="" style="display:block"></td>' +
      '<td style="padding-left:12px;font-weight:bold;color:' + accent + '">' + escapeHtml(name) + '</td></tr></table>' +
      '<h1 style="font-size:24px;line-height:1.25;margin:24px 0 12px">' + escapeHtml(definition.subject) + '</h1>' +
      paragraphs + '</td></tr></table></td></tr></table></body></html>',
    attachments: [{ filename: product + '.png', content: Buffer.from(png, 'base64'), contentType: 'image/png', cid }],
  };
}
