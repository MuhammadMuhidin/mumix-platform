import { z } from 'zod';
import { BackendError, call } from '@/lib/backend';
import { trustedClientIp } from '@/lib/trusted-client-ip';

const requestFields = z.strictObject({ email: z.string().max(512) });
const password = z.string().min(15).max(128);
const changeFields = z.strictObject({ token: z.string().max(64), password, confirmation: password })
  .refine(input => input.password === input.confirmation);
const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

async function readPasswordBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 8192) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function POST(request: Request, { params }: RouteContext<'/api/password-email/[operation]'>) {
  // Only the configured site origin may initiate changes. No cookies or browser-host data go upstream.
  const origin = process.env.APP_ORIGIN ?? 'https://wedding.mumix.biz.id';
  if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ error: 'Asal permintaan tidak diizinkan.' }, { status: 403, headers });
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return Response.json({ error: 'Data tidak valid.' }, { status: 415, headers });
  }
  const { operation } = await params;
  if (operation !== 'request' && operation !== 'change' && operation !== 'confirm-email') return new Response(null, { status: 404, headers });
  const schema = operation === 'request' ? requestFields : operation === 'confirm-email'
    ? z.strictObject({ token: z.string().max(64), operation: z.literal('confirm-email') }) : changeFields;
  const parsed = schema.safeParse(await readPasswordBody(request).catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Data tidak valid.' }, { status: 400, headers });

  try {
    const data = await call('auth', `/auth/password-email/${operation}`, z.strictObject({
      status: z.enum(['requested', 'changed', 'invalid', 'expired', 'conflict', 'setup_required', 'rate_limited', 'invalid_password']),
    }), { method: 'POST', body: parsed.data, clientIp: await trustedClientIp() });
    const status = { requested: 202, changed: 200, setup_required: 200, invalid: 400, invalid_password: 400, expired: 410, conflict: 409, rate_limited: 429 }[data.status];
    return Response.json(data, { status, headers });
  } catch (error) {
    const status = error instanceof BackendError && error.status === 400 ? 400 : 503;
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status, headers });
  }
}
