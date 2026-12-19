// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { Buffer } from 'node:buffer';
import { senderName } from './index.mjs';
import { marks } from './marks.mjs';

const content = {
  setup: {
    title: 'Atur kata sandi akun Anda',
    intro: 'Atur kata sandi akun pelanggan Anda untuk masuk.',
    action: 'Atur kata sandi',
    expiry: 'Tautan berlaku selama 24 jam dan hanya dapat digunakan sekali.',
    unsolicited: 'Jika Anda tidak mengenali permintaan ini, abaikan email ini.',
  },
  'email-change': {
    title: 'Konfirmasi email baru',
    intro: 'Admin meminta perubahan email untuk akun pelanggan Anda. Buka tautan dan pilih Konfirmasi email.',
    action: 'Buka konfirmasi email',
    expiry: 'Tautan berlaku selama 30 menit dan hanya dapat digunakan sekali.',
    unsolicited: 'Jika Anda tidak mengenali permintaan ini, abaikan email ini.',
  },
  reset: {
    title: 'Reset kata sandi akun Anda',
    intro: 'Kami menerima permintaan untuk mereset kata sandi akun Anda.',
    action: 'Reset kata sandi',
    expiry: 'Tautan berlaku selama 30 menit dan hanya dapat digunakan sekali.',
    unsolicited: 'Jika Anda tidak meminta reset, abaikan email ini. Kata sandi Anda tetap berlaku.',
  },
};

export function renderPasswordEmail(product, purpose, { to, url, messageId }) {
  const name = senderName(product);
  const { accent, png } = marks[product];
  const { title, intro, action, expiry, unsolicited } = content[purpose];
  const link = url.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  const cid = 'product-logo@mumix.biz.id';
  return {
    to,
    messageId,
    subject: title + ' · ' + name,
    text: [name, title, intro, action + ': ' + url, expiry, unsolicited, 'Email ini dikirim otomatis oleh sistem. Jangan balas email ini.'].join('\n\n'),
    html: `<!doctype html><html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f5f6;color:#172b24;font:16px/1.55 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f6"><tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #dce5df;border-radius:12px">
<tr><td style="padding:26px 24px">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td><img src="cid:${cid}" width="40" height="40" alt="" style="display:block"></td><td style="padding-left:12px;font-weight:bold;color:${accent}">${name}</td></tr></table>
<h1 style="font-size:24px;line-height:1.25;margin:24px 0 12px">${title}</h1>
<p style="margin:0 0 20px">${intro}</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="${accent}" style="border-radius:8px">
<a href="${link}" style="display:inline-block;padding:12px 20px;color:#fff;text-decoration:none;font-weight:bold">${action}</a>
</td></tr></table>
<p style="margin:20px 0 8px">${expiry}</p><p style="margin:0 0 8px;color:#52675d">${unsolicited}</p><p style="margin:0;color:#52675d">Email ini dikirim otomatis oleh sistem. Jangan balas email ini.</p>
</td></tr></table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`,
    attachments: [{ filename: product + '.png', content: Buffer.from(png, 'base64'), contentType: 'image/png', cid }],
  };
}

export function renderEmailChangeNotice(product, { to, messageId }) {
  const name = senderName(product);
  const { accent, png } = marks[product];
  const title = 'Permintaan perubahan email akun';
  const message = 'Admin meminta perubahan alamat email akun pelanggan Anda. Alamat saat ini tetap berlaku sampai email baru dikonfirmasi.';
  const help = 'Jika Anda tidak mengenali perubahan ini, segera hubungi layanan pelanggan Mumix melalui kanal resmi. Email ini tidak berisi tautan masuk atau kata sandi.';
  const cid = 'product-logo@mumix.biz.id';
  return {
    to, messageId, subject: title + ' · ' + name,
    text: [name, title, message, help, 'Email ini dikirim otomatis oleh sistem. Jangan balas email ini.'].join('\n\n'),
    html: `<!doctype html><html lang="id"><body style="font:16px/1.55 Arial,sans-serif;color:#172b24"><p style="color:${accent};font-weight:bold"><img src="cid:${cid}" width="40" height="40" alt=""> ${name}</p><h1>${title}</h1><p>${message}</p><p>${help}</p><p style="color:#52675d">Email ini dikirim otomatis oleh sistem. Jangan balas email ini.</p></body></html>`,
    attachments: [{ filename: product + '.png', content: Buffer.from(png, 'base64'), contentType: 'image/png', cid }],
  };
}
