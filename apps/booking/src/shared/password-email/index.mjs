// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { Buffer } from 'node:buffer';
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';

export const TOKEN_TTL = Object.freeze({ setup: 86_400, reset: 1_800, 'email-change': 1_800 });
const names = Object.freeze({ order: 'Mumix Resto', booking: 'Mumix Reservasi', cash: 'Mumix Kas', kos: 'Mumix Kos', laundry: 'Mumix Laundry', absen: 'Mumix Absen' });
const tokenPattern = /^[a-f0-9]{64}$/;
const emailPattern = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,63}$/;

export function normalizeEmail(value) {
  if (typeof value !== 'string') throw new Error('INVALID_EMAIL');
  const email = value.trim().toLowerCase();
  const [local, domain] = email.split('@');
  if (email.length > 254 || !emailPattern.test(email) || local.length > 64 ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
      domain.split('.').some(label => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) {
    throw new Error('INVALID_EMAIL');
  }
  return email;
}

export function hashToken(token) {
  if (typeof token !== 'string' || !tokenPattern.test(token)) throw new Error('INVALID_TOKEN');
  return createHash('sha256').update(token, 'ascii').digest('hex');
}

export function issueToken(purpose, now = new Date()) {
  if (!Object.hasOwn(TOKEN_TTL, purpose) || !(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('INVALID_TOKEN_REQUEST');
  }
  const token = randomBytes(32).toString('hex');
  return { token, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + TOKEN_TTL[purpose] * 1000) };
}

function contextBytes(context) {
  if (!context || !Object.hasOwn(names, context.product) || !Object.hasOwn(TOKEN_TTL, context.purpose) ||
      typeof context.accountId !== 'string' || !context.accountId || typeof context.jobId !== 'string' || !context.jobId ||
      !(context.expiresAt instanceof Date) || !Number.isFinite(context.expiresAt.getTime())) {
    throw new Error('INVALID_OUTBOX_CONTEXT');
  }
  return Buffer.from(JSON.stringify([context.product, context.purpose, context.accountId, context.jobId, normalizeEmail(context.email), context.expiresAt.toISOString()]));
}

function encryptionKey(key) {
  if (typeof key !== 'string' || !/^[a-fA-F0-9]{64}$/.test(key)) throw new Error('INVALID_OUTBOX_KEY');
  return Buffer.from(key, 'hex');
}

// Use an independently provisioned 256-bit key per product. Never log the plaintext or envelope.
export function sealToken(token, key, context) {
  hashToken(token);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(key), iv, { authTagLength: 16 });
  cipher.setAAD(contextBytes(context));
  const ciphertext = Buffer.concat([cipher.update(token, 'ascii'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

export function openToken(envelope, key, context, now = new Date()) {
  const aad = contextBytes(context);
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || context.expiresAt <= now) throw new Error('TOKEN_EXPIRED');
  if (typeof envelope !== 'string' || !/^[A-Za-z0-9_-]+$/.test(envelope) || envelope.length !== 123) throw new Error('INVALID_ENVELOPE');
  const data = Buffer.from(envelope, 'base64url');
  if (data.length !== 92) throw new Error('INVALID_ENVELOPE');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(key), data.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(aad);
  decipher.setAuthTag(data.subarray(12, 28));
  try {
    const token = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('ascii');
    hashToken(token);
    return token;
  } catch {
    throw new Error('INVALID_ENVELOPE');
  }
}

export function smtpOptions(env) {
  const port = Number(env.SMTP_PORT);
  const secure = env.SMTP_SECURE === 'true';
  if (!env.SMTP_HOST || !/^[a-zA-Z0-9.-]+$/.test(env.SMTP_HOST) ||
      ![465, 587].includes(port) || !['true', 'false'].includes(env.SMTP_SECURE) ||
      secure !== (port === 465) || env.SMTP_REQUIRE_TLS !== 'true' || !env.SMTP_PASSWORD ||
      /[\r\n]/.test(env.SMTP_PASSWORD)) throw new Error('INVALID_SMTP_CONFIG');
  const user = normalizeEmail(env.SMTP_USER);
  if (normalizeEmail(env.SMTP_FROM_EMAIL) !== user) throw new Error('INVALID_SMTP_SENDER');
  return { host: env.SMTP_HOST, port, secure, requireTLS: !secure,
    auth: { user, pass: env.SMTP_PASSWORD }, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
    logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true };
}

export function senderName(product) {
  if (!Object.hasOwn(names, product)) throw new Error('INVALID_PRODUCT');
  return names[product];
}

// SMTP errors may include secrets. Return only an allowlisted classification, never the error.
export function classifyFailure(error) {
  const code = error?.code;
  const status = Number(error?.responseCode);
  if (status >= 500 && status <= 599) return 'permanent';
  if (status >= 400 && status <= 499) return 'temporary';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNRESET', 'EAI_AGAIN'].includes(code)) return 'temporary';
  return 'permanent';
}

export function retryDelay(attempt, error) {
  if (classifyFailure(error) !== 'temporary' || !Number.isInteger(attempt)) return null;
  return [60_000, 300_000, 900_000][attempt - 1] ?? null;
}

// Caller injects the audited, pinned SMTP library from its own locked dependencies.
export function createMailer(createTransport, env, product) {
  const options = smtpOptions(env);
  const from = { name: senderName(product), address: options.auth.user };
  const transport = createTransport(options);
  return {
    async verify() { await transport.verify(); },
    async send(message) {
      const to = normalizeEmail(message.to);
      if (typeof message.subject !== 'string' || !message.subject || /[\r\n]/.test(message.subject) ||
          typeof message.text !== 'string' || typeof message.html !== 'string') throw new Error('INVALID_MESSAGE');
      const result = await transport.sendMail({
        from, to, subject: message.subject, text: message.text, html: message.html,
        messageId: message.messageId, attachments: message.attachments,
      });
      if (!Array.isArray(result.accepted) || !result.accepted.some(address => address.toLowerCase() === to)) {
        throw new Error('SMTP_NOT_ACCEPTED');
      }
      return { status: 'accepted' };
    },
    close() { transport.close?.(); },
  };
}
